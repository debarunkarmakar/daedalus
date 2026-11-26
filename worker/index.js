// Daedalus Worker.
// Two ways to run it:
//  - wrangler.api.jsonc: API only, for the GitHub Pages site (cross-origin, CORS allowlist).
//  - wrangler.jsonc: same code plus the static site (same origin), for a custom domain later.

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

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  if (env.ENQUIRIES) {
    // Simple rate limit: 5 submissions per address per hour.
    const rlKey = `rl:${ip}:${new Date().toISOString().slice(0, 13)}`;
    const count = Number((await env.ENQUIRIES.get(rlKey)) || 0);
    if (count >= 5) return reply(429, { ok: false, error: 'Too many messages. Please try again later.' });
    await env.ENQUIRIES.put(rlKey, String(count + 1), { expirationTtl: 3700 });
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
