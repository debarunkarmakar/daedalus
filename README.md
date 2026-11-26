# Daedalus website

Astro 7 static site plus a small Cloudflare Worker for the contact form.

- `npm run build`: builds `dist/`.
- Local preview with the form working: `node node_modules/wrangler/bin/wrangler.js dev --port 8795 --ip 127.0.0.1` (or the `daedalus` entry in `Desktop/.claude/launch.json`).
- Deploy (not done yet): create the KV namespace (`npx wrangler kv namespace create ENQUIRIES`), put its id in `wrangler.jsonc`, set the real domain in `src/data/site.js`, then `npm run deploy`. Optional secret `NOTIFY_WEBHOOK` forwards each enquiry.

Where things are:

- `src/data/site.js`: name, domain, description, nav.
- `src/styles/global.css`: design tokens (paper/ink, bronze accent, Newsreader + Geist + Geist Mono). `.ink` re-scopes the tokens dark for hero and closing bands.
- `src/components/Wing.astro`: the generated FIG. 01 wing drawing.
- `worker/index.js`: `/api/contact` (validation, honeypot, rate limit, KV store, optional webhook).
- `docs/STRATEGY.md`: positioning, commercial model, open decisions.

Copy rules: no invented clients, numbers, testimonials or logos; no durations, fees or volume language.
