// Daedalus Worker.
// Two ways to run it:
//  - wrangler.api.jsonc: API only, for the GitHub Pages site (cross-origin, CORS allowlist).
//  - wrangler.jsonc: same code plus the static site (same origin), for a custom domain later.

import { EmailMessage } from 'cloudflare:email';

const FIELDS = { name: 120, company: 160, email: 200, phone: 40, role: 120, interest: 40, message: 4000 };
const REQUIRED = ['name', 'company', 'email', 'message'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (url.pathname === '/api/contact') {
      if (request.method === 'OPTIONS') return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST, OPTIONS' } });
      // Browsers send Origin on cross-site posts; refuse origins we don't serve.
      if (request.headers.get('origin') && !cors && !sameOrigin(request)) return new Response('Forbidden', { status: 403 });
      const res = await contact(request, env);
      for (const [k, v] of Object.entries(cors || {})) res.headers.set(k, v);
      return res;
    }
    if (url.pathname === '/api/status') return Response.json({ ok: true }, { headers: cors || {} });
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not found', { status: 404 });
  },
};

// Minimal RFC 5322 message: one UTF-8 text part, base64 body, encoded subject.
function encodeHeader(v) {
  return /^[\x20-\x7e]*$/.test(v) ? v : '=?UTF-8?B?' + b64(new TextEncoder().encode(v)) + '?=';
}
function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/.{76}/g, '$&\r\n');
}
function mime({ from, to, replyTo, subject, text }) {
  const safe = (v) => String(v).replace(/[\r\n]/g, ' ');
  return [
    `From: ${safe(from)}`,
    `To: ${safe(to)}`,
    ...(replyTo ? [`Reply-To: ${safe(replyTo)}`] : []),
    `Subject: ${encodeHeader(safe(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@daedalus>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(new TextEncoder().encode(text)),
  ].join('\r\n');
}

function sameOrigin(request) {
  return request.headers.get('origin') === new URL(request.url).origin;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('origin');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type, accept',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

async function contact(request, env) {
  const wantsJson = (request.headers.get('accept') || '').includes('application/json');
  const thanks = env.THANKS_URL || new URL('/thanks/', request.url).href;
  const reply = (status, body) =>
    wantsJson
      ? Response.json(body, { status })
      : status === 200
        ? Response.redirect(thanks, 303)
        : new Response(body.error, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  // Rate limit first, at Cloudflare's edge (binding FORM_LIMIT), so floods cost almost nothing.
  if (env.FORM_LIMIT) {
    const { success } = await env.FORM_LIMIT.limit({ key: ip });
    if (!success) return reply(429, { ok: false, error: 'Too many messages. Please wait a minute and try again.' });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(400, { ok: false, error: 'Could not read the form.' });
  }
  // Honeypot: bots fill every field. Pretend success so they learn nothing.
  if ((form.get('website') || '').toString().trim()) return reply(200, { ok: true });

  const data = {};
  for (const [k, max] of Object.entries(FIELDS)) data[k] = (form.get(k) || '').toString().trim().slice(0, max);
  const missing = REQUIRED.filter((k) => !data[k]);
  if (missing.length || !EMAIL.test(data.email)) {
    return reply(422, { ok: false, error: 'Please give your name, company, a valid email and a message.' });
  }


  // Turnstile: proves a person sent it, usually without them seeing anything.
  if (env.TURNSTILE_SECRET) {
    const token = (form.get('cf-turnstile-response') || '').toString();
    if (!token || token.length > 2048) return reply(403, { ok: false, error: 'Please complete the check above the Send button and try again.' });
    const body = new FormData();
    body.append('secret', env.TURNSTILE_SECRET);
    body.append('response', token);
    body.append('remoteip', ip);
    body.append('idempotency_key', crypto.randomUUID());
    let verdict;
    try {
      verdict = await (await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body })).json();
    } catch {
      return reply(503, { ok: false, error: 'We could not check the form just now. Please try again in a minute.' });
    }
    const hosts = (env.TURNSTILE_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!verdict.success || (hosts.length && !hosts.includes(verdict.hostname))) {
      return reply(403, { ok: false, error: 'We could not confirm this was sent by a person. Please try again.' });
    }
  }

  const record = {
    ...data,
    received: new Date().toISOString(),
    country: request.cf?.country || null,
    origin: request.headers.get('origin') || null,
    referer: request.headers.get('referer') || null,
  };
  const key = `enq:${record.received}:${crypto.randomUUID().slice(0, 8)}`;

  try {
    if (!env.ENQUIRIES) throw new Error('ENQUIRIES binding missing');
    await env.ENQUIRIES.put(key, JSON.stringify(record));
  } catch (err) {
    console.error('enquiry store failed', err);
    return reply(500, { ok: false, error: 'Something went wrong on our side. Please try again.' });
  }

  // Email alert, off until a Daedalus domain is on Cloudflare Email Routing. Needs the send_email
  // binding NOTIFY plus vars NOTIFY_FROM (an address on that domain) and NOTIFY_TO (a verified inbox).
  if (env.NOTIFY && env.NOTIFY_FROM && env.NOTIFY_TO) {
    try {
      const text = [
        `New enquiry from the Daedalus website`,
        '',
        `${data.name}${data.role ? ', ' + data.role : ''} at ${data.company}`,
        `Email: ${data.email}${data.phone ? '   Phone: ' + data.phone : ''}`,
        `Interest: ${data.interest || 'n/a'}   Country: ${record.country || 'n/a'}`,
        '',
        data.message,
        '',
        `Reference: ${key}`,
      ].join('\n');
      const raw = mime({ from: env.NOTIFY_FROM, to: env.NOTIFY_TO, replyTo: data.email, subject: `Enquiry: ${data.company} (${data.name})`, text });
      await env.NOTIFY.send(new EmailMessage(env.NOTIFY_FROM, env.NOTIFY_TO, raw));
    } catch (err) {
      console.error('email alert failed', err);
    }
  }

  // Optional: forward to a webhook (Slack, Telegram relay, CRM). Set NOTIFY_WEBHOOK as a secret.
  // A failed notification never loses the enquiry: it is already stored.
  if (env.NOTIFY_WEBHOOK) {
    try {
      await fetch(env.NOTIFY_WEBHOOK, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `New Daedalus enquiry from ${data.name} (${data.company})`, enquiry: record }),
      });
    } catch (err) {
      console.error('notify failed', err);
    }
  }
  return reply(200, { ok: true });
}
