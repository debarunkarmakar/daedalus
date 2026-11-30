// Interactions for the Sarvesh Analytics case study.
// Everything that comes back from the live endpoint is inserted as text, never as HTML.

const MCP = 'https://www.sarveshanalytics.com/mcp';
const LIVE_HOST = 'https://www.sarveshanalytics.com/';
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const k of kids) n.append(k);
  return n;
};

export function initCase() {
  // The stepper is in the second screen; the rest is further down. Set them up after first paint,
  // when the browser is idle, so start-up stays light.
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
  initStepper();
  idle(() => initMap());
  // The ACCURRA Connect demo is loaded only when the reader gets near it, so it costs nothing at start-up.
  const connect = document.querySelector('.cs-connect');
  if (connect) {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      import('./connect.js').then((m) => m.initConnect(connect));
    }, { rootMargin: '600px 0px' });
    io.observe(connect);
  }
  // A prerendered page should not call the live system until someone actually opens it.
  const live = () => idle(() => initConsole());
  if (document.prerendering) document.addEventListener('prerenderingchange', live, { once: true });
  else live();
}

/* ---------- Journey stepper ---------- */
let goTo = () => {};
function initStepper() {
  const root = $('.cs-stepper');
  if (!root) return;
  const tabs = $$('[role=tab]', $('.cs-rail', root));
  const panels = $$('.cs-panel', root);
  const progress = $('.cs-progress', root);
  let i = 0;
  let timer = null;

  const rail = $('.cs-rail', root);
  goTo = (n, focus = false, scroll = true) => {
    i = (n + tabs.length) % tabs.length;
    tabs.forEach((t, k) => {
      t.setAttribute('aria-selected', String(k === i));
      t.tabIndex = k === i ? 0 : -1;
    });
    panels.forEach((p, k) => (p.dataset.active = String(k === i)));
    progress.style.setProperty('--p', i + 1);
    // Scroll only the rail sideways (on narrow screens), never the page.
    if (scroll && rail.scrollWidth > rail.clientWidth) {
      rail.scrollTo({ left: tabs[i].offsetLeft - rail.clientWidth / 2 + tabs[i].offsetWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
    }
    if (focus) tabs[i].focus();
  };

  const stop = () => {
    clearInterval(timer);
    timer = null;
    const b = $('[data-play]', root);
    b.setAttribute('aria-pressed', 'false');
    b.textContent = 'Play the journey';
  };

  tabs.forEach((t, k) => t.addEventListener('click', () => { stop(); goTo(k); }));
  $('.cs-rail', root).addEventListener('keydown', (e) => {
    const map = { ArrowRight: 1, ArrowLeft: -1 };
    if (e.key in map) { e.preventDefault(); stop(); goTo(i + map[e.key], true); }
    if (e.key === 'Home') { e.preventDefault(); stop(); goTo(0, true); }
    if (e.key === 'End') { e.preventDefault(); stop(); goTo(tabs.length - 1, true); }
  });
  $$('[data-step]', root).forEach((b) => b.addEventListener('click', () => { stop(); goTo(i + Number(b.dataset.step)); }));
  $('[data-play]', root).addEventListener('click', (e) => {
    if (timer) return stop();
    e.currentTarget.setAttribute('aria-pressed', 'true');
    e.currentTarget.textContent = 'Pause';
    timer = setInterval(() => (i === tabs.length - 1 ? stop() : goTo(i + 1)), 5200);
  });

  // Before / after
  const toggles = $$('.cs-toggle button');
  toggles.forEach((b) => b.addEventListener('click', () => {
    root.dataset.mode = b.dataset.mode;
    toggles.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));

  // The first stage is already marked active in the HTML, so nothing to write on load.
}

/* ---------- Live console (real MCP calls) ---------- */
let rpcId = 0;
async function callTool(name, args) {
  const request = { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } };
  const t0 = performance.now();
  const res = await fetch(MCP, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(request),
  });
  const response = await res.json();
  const ms = Math.round(performance.now() - t0);
  if (!res.ok || response.error || response.result?.isError) throw Object.assign(new Error('tool error'), { request, response, ms });
  const text = response.result?.content?.find((c) => c.type === 'text')?.text ?? '';
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { request, response, data, ms };
}

function safeLink(url) {
  return typeof url === 'string' && url.startsWith(LIVE_HOST) ? url : null;
}

function initConsole() {
  const root = $('.cs-console');
  if (!root) return;
  const human = $('.cs-human', root);
  const agent = $('.cs-agent code', root);
  const forms = { search: $('[data-form=search]', root), select: $('[data-form=select]', root) };
  let started = false;

  $$('.cs-tabs button', root).forEach((b) => b.addEventListener('click', () => {
    $$('.cs-tabs button', root).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    for (const [k, f] of Object.entries(forms)) f.hidden = k !== b.dataset.tool;
    run(b.dataset.tool);
  }));
  $$('.cs-view button', root).forEach((b) => b.addEventListener('click', () => {
    root.dataset.view = b.dataset.view;
    $$('.cs-view button', root).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  $$('.cs-suggest button', root).forEach((b) => b.addEventListener('click', () => {
    $('#cs-q').value = b.dataset.q;
    run('search');
  }));
  forms.search.addEventListener('submit', (e) => { e.preventDefault(); run('search'); });
  forms.select.addEventListener('submit', (e) => { e.preventDefault(); run('select'); });
  const gas = $('#cs-gas');
  const syncLevel = () => ($('[data-only=oxygen]', root).hidden = gas.value !== 'oxygen');
  gas.addEventListener('change', syncLevel);
  syncLevel();

  function showAgent(request, response, ms) {
    agent.replaceChildren(
      el('span', { className: 'c', textContent: `// POST ${MCP}\n` }),
      el('span', { className: 'h', textContent: '→ request\n' }),
      JSON.stringify(request, null, 2) + '\n\n',
      el('span', { className: 'h', textContent: `← response${ms ? ` in ${ms} ms` : ''}\n` }),
      truncate(JSON.stringify(response, null, 2), 3500),
    );
  }

  async function run(tool) {
    started = true;
    human.replaceChildren(el('p', { className: 'cs-wait', textContent: 'Asking the live system ' }));
    agent.textContent = '';
    try {
      if (tool === 'search') {
        const query = $('#cs-q').value.trim() || 'oxygen';
        const r = await callTool('search_site', { query, limit: 5 });
        showAgent(r.request, r.response, r.ms);
        renderSearch(r.data, r.ms);
      } else {
        const args = { gas: gas.value, area: $('#cs-area').value, sample: $('#cs-sample').value };
        if (gas.value === 'oxygen') args.level = $('#cs-level').value;
        const r = await callTool('recommend_analyser', args);
        showAgent(r.request, r.response, r.ms);
        renderSelect(r.data, r.ms);
      }
    } catch (err) {
      if (err.request) showAgent(err.request, err.response, err.ms);
      human.replaceChildren(el('p', { textContent: 'The live system did not answer just now. Please try again in a moment, or open sarveshanalytics.com directly.' }));
    }
  }

  function meta(ms, what) {
    return el('p', { className: 'meta' }, el('b', { textContent: 'LIVE' }), ` · ${what} · answered in ${ms} ms`);
  }

  function renderSearch(data, ms) {
    const results = Array.isArray(data) ? data : data?.results || [];
    if (!results.length) {
      human.replaceChildren(meta(ms, 'search_site'), el('p', { textContent: 'No pages matched. Try a gas or an application, such as “oxygen in nitrogen”.' }));
      return;
    }
    const items = results.slice(0, 5).map((r) => {
      const href = safeLink(r.url);
      const a = el(href ? 'a' : 'div', { className: 'res' });
      if (href) { a.href = href; a.rel = 'noopener'; a.target = '_blank'; }
      a.append(el('em', { textContent: r.group || 'Page' }), el('strong', { textContent: r.title || '' }), el('span', { textContent: r.summary || '' }));
      return a;
    });
    human.replaceChildren(meta(ms, 'search_site'), ...items);
  }

  function renderSelect(d, ms) {
    if (!d || typeof d !== 'object') {
      human.replaceChildren(meta(ms, 'recommend_analyser'), el('p', { textContent: String(d) }));
      return;
    }
    const blocks = [];
    const add = (label, list) => {
      const arr = (Array.isArray(list) ? list : [list]).filter(Boolean);
      if (!arr.length) return;
      blocks.push(el('div', { className: 'blk' }, el('span', { className: 'label', textContent: label }), ...arr.map((t) => el('p', { textContent: t }))));
    };
    add('Models', d.models);
    add('Why', d.why);
    add('Sample handling', d.sample_handling);
    add('Check before ordering', d.check_before_ordering);
    const links = (d.links || []).map((l) => [safeLink(l.url), l.label]).filter(([u]) => u);
    const linkRow = links.length
      ? el('p', {}, ...links.flatMap(([u, label], k) => [k ? ' · ' : '', el('a', { href: u, rel: 'noopener', target: '_blank', textContent: `${label} ↗` })]))
      : '';
    human.replaceChildren(meta(ms, 'recommend_analyser'), el('h4', { textContent: d.title || 'Recommendation' }), ...blocks, linkRow, d.note ? el('p', { className: 'cs-fine', textContent: d.note, style: 'padding:12px 0 0' }) : '');
  }

  // Start the first query when the console scrolls into view, so it is already alive.
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !started) { io.disconnect(); run('search'); }
    }, { threshold: 0, rootMargin: '0px 0px -20% 0px' });
    io.observe(root);
  } else run('search');
}

function truncate(s, n) {
  return s.length > n ? s.slice(0, n) + '\n  … (truncated for display)' : s;
}

/* ---------- Map it to your company ---------- */
const KIND = {
  maker: { name: 'an equipment or instrument maker', order: ['found', 'quote', 'service', 'truth', 'stores', 'tenders'] },
  distributor: { name: 'an industrial distributor', order: ['quote', 'stores', 'truth', 'found', 'tenders', 'service'] },
  epc: { name: 'an EPC or engineering firm', order: ['tenders', 'quote', 'truth', 'stores', 'found', 'service'] },
  plant: { name: 'a process plant', order: ['truth', 'service', 'stores', 'quote', 'tenders', 'found'] },
};
const PAIN = {
  found: { label: 'Being found by the right buyers', start: 'a digital front door', parts: [['A digital front door', 'a page for every product and application, a data sheet buyers fill in, and direct access for AI assistants', 0]] },
  quote: { label: 'Faster, more accurate quotes', start: 'the enquiry-to-quote pipeline', parts: [['One pipeline from enquiry to quote', 'one number, one status, history carried over', 3], ['Order checks', 'credit, margin and the PO against the quote, at the point of order', 4]] },
  stores: { label: 'Stock and purchasing under control', start: 'stores and purchasing', parts: [['Stores and purchasing', 'materials reserved by order, indents, approvals by value, a vendor portal', 5]] },
  service: { label: 'Service and installed base as revenue', start: 'the installed base', parts: [['Installed base and service', 'every instrument with its calibration, visits and contracts', 7], ['Customer accounts', 'orders and instruments visible to customers', 6]] },
  tenders: { label: 'Winning tenders', start: 'a tender agent', parts: [['A tender agent', 'public tenders read daily and matched to your catalogue, measured before it is trusted', 8]] },
  truth: { label: 'One version of the truth', start: 'the operating core', parts: [['The operating core', 'one system replacing the legacy ERP and the spreadsheets around it, in stages', 3]] },
};

function initMap() {
  const form = $('.cs-map');
  if (!form) return;
  const out = $('.cs-result', form);

  const render = () => {
    const kind = KIND[form.kind.value] || KIND.maker;
    const picked = $$('input[name=pain]:checked', form).map((x) => x.value);
    const ordered = kind.order.filter((p) => picked.includes(p));
    if (!ordered.length) {
      out.replaceChildren(el('p', { className: 'muted', textContent: 'Choose what would change the business most, and we will show where we would begin.' }));
      return;
    }
    const first = PAIN[ordered[0]];
    const seen = new Set();
    const items = ordered.flatMap((p) => PAIN[p].parts).filter(([h]) => !seen.has(h) && seen.add(h));
    const list = el('ul', {}, ...items.map(([h, p, stage]) => {
      const a = el('a', { href: '#journey', textContent: 'see it at Sarvesh' });
      a.addEventListener('click', () => goTo(stage));
      return el('li', {}, el('b', { textContent: h }), `: ${p} (`, a, ')');
    }));
    const note = `We are ${kind.name}. What would change the business most: ${ordered.map((p) => PAIN[p].label.toLowerCase()).join('; ')}. (From the Sarvesh Analytics case.)`;
    const interest = { found: 'front-door', quote: 'operating-system', stores: 'operating-system', service: 'operating-system', tenders: 'agents', truth: 'operating-system' }[ordered[0]];
    const href = `${BASE}contact/?interest=${encodeURIComponent(interest)}&note=${encodeURIComponent(note)}`;
    out.replaceChildren(
      el('span', { className: 'label', textContent: 'Where we would begin' }),
      el('h3', {}, `For ${kind.name}, we would start with `, el('em', { textContent: `${first.start}.` })),
      list,
      el('div', { className: 'actions' }, el('a', { className: 'btn', href }, 'Begin a conversation ', el('span', { className: 'arr', textContent: '→' }))),
    );
  };

  form.addEventListener('change', render);
  render();
}
