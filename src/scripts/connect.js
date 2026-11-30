// ACCURRA Connect demonstration for the Sarvesh Analytics case.
// Three simulated ACCURRA analysers, an alarm to acknowledge and a guided calibration that follows the
// analyser's remote-calibration sequence. Everything runs in the browser; nothing is sent anywhere.
// Tests can speed it up with <section data-speed="8">.

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DT = 0.5;            // simulated seconds per tick
const KEEP = 120;          // samples kept for the sparkline (60 s)

const ANALYSERS = [
  { id: 'o2', name: 'Furnace 1 · O2', unit: '%', dec: 2, base: 3.1, wob: 0.45, noise: 0.035, a1: 5, a2: 8, due: 9, span: 20.9, tol: 0.08 },
  { id: 'co', name: 'Stack · CO', unit: 'ppm', dec: 0, base: 118, wob: 22, noise: 3, a1: 400, a2: 800, due: 21 },
  { id: 'h2o', name: 'Dryer outlet · Moisture', unit: 'ppm', dec: 1, base: 34, wob: 4, noise: 0.4, a1: 100, a2: 200, due: 3 },
];

const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dateIn = (days) => new Date(Date.now() + days * 86400000).toLocaleDateString([], { day: 'numeric', month: 'short' });
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
const smooth = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

export function initConnect(root) {
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const speed = () => Math.max(1, Number(root.dataset.speed) || 1);
  let t = 0, timer = null, ackAt = null, alarmSince = null, lastSig = '', clearTimer = null;

  const A = ANALYSERS.map((cfg) => ({
    cfg, v: cfg.base, hist: [], on: { a1: false, a2: false }, exc: null, cal: null,
    card: root.querySelector(`.cn-card[data-id="${cfg.id}"]`),
  }));
  const byId = Object.fromEntries(A.map((a) => [a.cfg.id, a]));

  // ---- process model --------------------------------------------------------------
  function natural(a) {
    const c = a.cfg;
    return c.base + c.wob * Math.sin(t / 9 + c.base) + c.noise * gauss();
  }
  function step(a) {
    const c = a.cfg;
    let v = natural(a);
    if (a.exc) {
      const e = t - a.exc.t0;
      const shape = e < 7 ? smooth(e / 7) : e < 12 ? 1 : 1 - smooth((e - 12) / 10);
      v += a.exc.peak * shape;
      if (e > 22) { a.exc = null; excBtn.disabled = false; }
    }
    if (a.cal) v = calValue(a, v);
    a.v = Math.max(0, v);
    a.hist.push(a.v);
    if (a.hist.length > KEEP) a.hist.shift();
  }

  // ---- calibration (the analyser's sequence: enter, zero, accept, span, accept) ---------------
  const calBox = $('.cn-cal'), calText = $('.cn-cal-text'), stab = $('.cn-stab'), steps = [...root.querySelectorAll('.cn-steps li')];
  function calValue(a, natural) {
    const k = a.cal;
    const since = t - k.t0;
    if (k.phase === 'enter' || k.phase === 'zero-accept' || k.phase === 'span-accept') return k.from + (k.target - k.from) * (1 - Math.exp(-since / 0.9)) + a.cfg.noise * 0.3 * gauss();
    if (k.phase === 'zero' || k.phase === 'span') return k.from + (k.target - k.from) * (1 - Math.exp(-since / 0.9)) + a.cfg.noise * 0.3 * gauss();
    if (k.phase === 'release') return k.from + (natural - k.from) * smooth(since / 4);
    return natural;
  }
  function calPhase(a, phase, target) {
    a.cal.phase = phase; a.cal.t0 = t; a.cal.from = a.v; a.cal.stableFor = 0;
    if (target !== undefined) a.cal.target = target;
  }
  function calTick(a) {
    const k = a.cal; if (!k) return;
    const since = t - k.t0;
    const recent = a.hist.slice(-8);   // last 4 s
    const spread = recent.length ? Math.max(...recent) - Math.min(...recent) : 99;
    const steady = spread <= a.cfg.tol && since > 2;
    if (k.phase === 'zero' || k.phase === 'span') {
      k.stableFor = steady ? k.stableFor + DT : 0;
      stab.classList.toggle('ok', steady);
      stab.querySelector('i').style.width = `${Math.min(100, (a.cfg.tol / Math.max(spread, 1e-6)) * 100)}%`;
      stab.querySelector('.cn-stab-txt').textContent = steady ? 'Stable' : 'Settling';
    }
    if (k.phase === 'enter' && since >= 1.5) {
      log(`${a.cfg.name}: analyser entered calibration (state 01)`);
      calPhase(a, 'zero', 0); show(1, 'Zero gas on. Waiting for the reading to settle…');
    } else if (k.phase === 'zero' && k.stableFor >= 1.5) {
      log(`${a.cfg.name}: zero accepted at ${fmt(a)} (state 07)`, 'ok');
      calPhase(a, 'zero-accept', 0); show(1, 'Zero accepted by the analyser.');
    } else if (k.phase === 'zero-accept' && since >= 1.5) {
      calPhase(a, 'span', a.cfg.span); show(2, `Span gas on (${a.cfg.span} ${a.cfg.unit}). Waiting for the reading to settle…`);
    } else if (k.phase === 'span' && k.stableFor >= 1.5) {
      log(`${a.cfg.name}: span accepted at ${fmt(a)}, calibration complete`, 'ok');
      calPhase(a, 'span-accept', a.cfg.span); show(3, `Calibration complete. Next due ${dateIn(30)}.`);
      a.cfg.due = 30; foot(a);
    } else if (k.phase === 'span-accept' && since >= 2) {
      calPhase(a, 'release'); log(`${a.cfg.name}: returned to Panel mode, back on process gas`);
    } else if (k.phase === 'release' && since >= 4) {
      a.cal = null; calBtn.disabled = false; calBtn.textContent = 'Calibrate the furnace O2 again';
    }
  }
  function show(n, text) {
    steps.forEach((li, i) => { li.className = i < n || (n === 3 && i === 3) ? 'done' : i === n ? 'now' : ''; });
    calText.textContent = text;
    stab.hidden = !(text.includes('settle'));
  }

  // ---- alarms ---------------------------------------------------------------------------------
  const bar = $('.cn-alarm'), barText = $('.cn-alarm-text'), ackBtn = $('.cn-ack'), logEl = $('.cn-log');
  const fmt = (a, v = a.v) => `${v.toFixed(a.cfg.dec)} ${a.cfg.unit}`;
  function log(text, cls = '') {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    const b = document.createElement('b'); b.textContent = clock();
    li.append(b, document.createTextNode(text));
    logEl.prepend(li);
    while (logEl.children.length > 30) logEl.lastChild.remove();
  }
  function alarms(a) {
    if (a.cal) { a.on = { a1: false, a2: false }; return; }
    for (const [k, label] of [['a1', 'Alarm 1'], ['a2', 'Alarm 2']]) {
      const now = a.v >= a.cfg[k];
      if (now !== a.on[k]) log(`${a.cfg.name}: ${label} ${now ? 'ON' : 'cleared'} at ${fmt(a)}`, now ? k : 'ok');
      a.on[k] = now;
    }
  }
  function renderBar() {
    const act = A.filter((a) => a.on.a1 || a.on.a2);
    const sig = act.map((a) => `${a.cfg.id}${a.on.a2 ? 2 : 1}`).join();
    if (sig !== lastSig) {
      if (act.length && !lastSig) alarmSince = clock();
      const before = new Set(lastSig.split(',')), added = act.length && sig.split(',').some((k) => !before.has(k));
      if (added) ackAt = null; // a new or worse alarm needs a new acknowledgement
      if (!act.length && lastSig) {
        bar.className = 'cn-alarm cleared'; bar.hidden = false;
        barText.textContent = 'All alarms cleared.';
        ackBtn.hidden = true;
        clearTimeout(clearTimer); clearTimer = setTimeout(() => { if (!lastSig) bar.hidden = true; }, 4000 / speed());
      }
      lastSig = sig;
    }
    if (!act.length) return;
    clearTimeout(clearTimer);
    const worst = act.find((a) => a.on.a2) || act[0];
    const lvl = worst.on.a2 ? 'a2' : 'a1';
    bar.className = `cn-alarm ${lvl === 'a1' ? 'a1' : ''} ${ackAt ? 'acked' : ''}`;
    bar.hidden = false; ackBtn.hidden = false;
    barText.textContent = '';
    const b = document.createElement('b'); b.textContent = `${worst.cfg.name}: ${lvl === 'a2' ? 'Alarm 2' : 'Alarm 1'}`;
    const s = document.createElement('small');
    s.textContent = `${fmt(worst)} now · setpoint ${fmt(worst, worst.cfg[lvl])} · since ${alarmSince}` + (ackAt ? ` · acknowledged ${ackAt}` : '');
    barText.append(b, document.createTextNode(' '), s);
    ackBtn.disabled = !!ackAt;
    ackBtn.textContent = ackAt ? 'Acknowledged' : 'Acknowledge';
  }
  ackBtn.addEventListener('click', () => { ackAt = clock(); log('Alarm acknowledged by the operator'); renderBar(); });

  // ---- cards ------------------------------------------------------------------------------------
  function foot(a) {
    const c = a.cfg, q = (k) => a.card.querySelector(`[data-k="${k}"]`);
    q('a1').textContent = `${c.a1} ${c.unit}`; q('a2').textContent = `${c.a2} ${c.unit}`;
    const d = q('cal'); d.textContent = c.due <= 3 ? `Due in ${c.due} d` : dateIn(c.due); d.className = c.due <= 3 ? 'due' : '';
  }
  function render(a) {
    const card = a.card, c = a.cfg;
    const cls = a.cal ? 'cal' : a.on.a2 ? 'a2' : a.on.a1 ? 'a1' : '';
    card.className = `cn-card ${cls}`;
    card.querySelector('.cn-state').textContent = a.cal ? 'Calibrating' : a.on.a2 ? 'Alarm 2' : a.on.a1 ? 'Alarm 1' : 'Normal';
    card.querySelector('.v').textContent = a.v.toFixed(c.dec);
    card.querySelector('.u').textContent = c.unit;
    spark(card.querySelector('canvas'), a);
  }
  function spark(cv, a) {
    const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const vals = a.hist; if (vals.length < 2) return;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    for (const s of [a.cfg.a1, a.cfg.a2]) if (s > hi && hi >= 0.6 * s) hi = s;
    const pad = Math.max((hi - lo) * 0.15, a.cfg.noise * 4); lo = Math.max(0, lo - pad); hi += pad;
    const X = (i) => (i / (KEEP - 1)) * w, Y = (v) => h - 4 - ((v - lo) / (hi - lo)) * (h - 10);
    const off = KEEP - vals.length;
    const css = getComputedStyle(root);
    for (const [s, col] of [[a.cfg.a1, css.getPropertyValue('--a1')], [a.cfg.a2, css.getPropertyValue('--a2')]]) {
      if (s < lo || s > hi) continue;
      g.strokeStyle = col; g.globalAlpha = .9; g.setLineDash([4, 4]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, Math.round(Y(s)) + .5); g.lineTo(w, Math.round(Y(s)) + .5); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    }
    const ink = css.getPropertyValue('--ink').trim() || '#f1ede4';
    g.beginPath(); vals.forEach((v, i) => (i ? g.lineTo(X(i + off), Y(v)) : g.moveTo(X(i + off), Y(v))));
    g.strokeStyle = ink; g.lineWidth = 1.75; g.lineJoin = 'round'; g.stroke();
    g.lineTo(X(KEEP - 1), h); g.lineTo(X(off), h); g.closePath();
    g.fillStyle = 'rgba(241,237,228,.07)'; g.fill();
    g.beginPath(); g.arc(X(KEEP - 1), Y(vals[vals.length - 1]), 3, 0, Math.PI * 2); g.fillStyle = ink; g.fill();
  }

  // ---- controls ---------------------------------------------------------------------------------
  const excBtn = root.querySelector('[data-act="excursion"]');
  const calBtn = root.querySelector('[data-act="calibrate"]');
  excBtn.addEventListener('click', () => {
    const co = byId.co; if (co.exc) return;
    co.exc = { t0: t, peak: 760 + Math.random() * 120 };
    excBtn.disabled = true;
    log('Stack · CO: gas excursion starts (simulated)');
    start();
  });
  calBtn.addEventListener('click', () => {
    const o2 = byId.o2; if (o2.cal) return;
    o2.cal = { phase: 'enter', t0: t, from: o2.v, target: o2.v, stableFor: 0 };
    calBtn.disabled = true; calBox.hidden = false;
    log('Furnace 1 · O2: remote zero + span calibration started');
    show(0, 'Asking the analyser to enter calibration…');
    start();
  });

  // ---- loop -------------------------------------------------------------------------------------
  function tick() {
    t += DT;
    for (const a of A) { step(a); calTick(a); alarms(a); render(a); }
    renderBar();
  }
  // a timeout chain rather than setInterval, so a change of data-speed applies on the next tick
  function loop() { tick(); timer = setTimeout(loop, 500 / speed()); }
  function start() {
    if (timer) return;
    timer = setTimeout(loop, 500 / speed());
  }
  function stop() { clearTimeout(timer); timer = null; }

  // Fill the last minute so the sparklines start full, then run only while the demo is on screen.
  for (let i = 0; i < KEEP; i++) { t += DT; for (const a of A) step(a); }
  for (const a of A) { foot(a); render(a); }
  const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { rootMargin: '120px' });
  io.observe(root.querySelector('.cn-demo'));
  addEventListener('resize', () => A.forEach(render));
  if (reduced) root.classList.add('cn-reduced');
}
