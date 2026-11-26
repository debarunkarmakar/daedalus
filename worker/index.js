// Daedalus site Worker. Static pages are served from ./dist by the assets binding;
// this script only runs for /api/* (see run_worker_first in wrangler.jsonc).

const FIELDS = { name: 120, company: 160, email: 200, phone: 40, role: 120, interest: 40, message: 4000 };
const REQUIRED = ['name', 'company', 'email', 'message'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/contact') {
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
      return contact(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};

async function contact(request, env) {
  const wantsJson = (request.headers.get('accept') || '').includes('application/json');
  const reply = (status, body) =>
    wantsJson
      ? Response.json(body, { status })
      : status === 200
        ? Response.redirect(new URL('/thanks/', request.url).href, 303)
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
    referer: request.headers.get('referer') || null,
  };
  const key = `enq:${record.received}:${crypto.randomUUID().slice(0, 8)}`;

  try {
    if (env.ENQUIRIES) await env.ENQUIRIES.put(key, JSON.stringify(record));
    // Optional: forward to a webhook (Slack, email relay, CRM). Set NOTIFY_WEBHOOK as a secret.
    if (env.NOTIFY_WEBHOOK) {
      await fetch(env.NOTIFY_WEBHOOK, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `New Daedalus enquiry from ${data.name} (${data.company})`, enquiry: record }),
      });
    }
  } catch (err) {
    console.error('enquiry store failed', err);
    return reply(500, { ok: false, error: 'Something went wrong on our side. Please try again.' });
  }
  return reply(200, { ok: true });
}
