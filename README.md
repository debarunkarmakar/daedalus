# Daedalus

**Industrial AI, engineered to hold.** Daedalus rebuilds the operating core of industrial companies, the systems where
their know-how, data and decisions live, and puts AI to work inside it.

[Visit the site](https://debarunkarmakar.github.io/daedalus/) · [Read the first case](https://debarunkarmakar.github.io/daedalus/work/sarvesh-analytics/)

![The Daedalus home page](.github/preview.png)

This repository is the source of the site. The case study is interactive: it calls the client's live MCP endpoint from
the visitor's browser, and its plant chapter runs simulated gas analysers with an alarm to acknowledge and a calibration
to walk through.

## Development

Astro 7 static site plus a small Cloudflare Worker for the contact form.

- `npm run build`: builds `dist/`.
- Local preview with the form working: `node node_modules/wrangler/bin/wrangler.js dev --port 8795 --ip 127.0.0.1` (or the `daedalus` entry in `Desktop/.claude/launch.json`).
- Live site: GitHub Pages at https://debarunkarmakar.github.io/daedalus/, deployed by `.github/workflows/pages.yml` on every push to `main`.
- Contact form: `worker/index.js` runs as the `daedalus-api` Worker (`npm run deploy:api`, config `wrangler.api.jsonc`), storing enquiries in KV. The Pages build points the form at it through `CONTACT_ENDPOINT` in the workflow. Read enquiries with `npm run enquiries` (or `npm run enquiries -- 5`).
- Email alerts (off until Daedalus has a domain): enable Cloudflare Email Routing on the domain, verify the inbox you want alerts in, then add to `wrangler.api.jsonc` a `send_email` binding `{ "name": "NOTIFY", "destination_address": "<your inbox>" }` and vars `NOTIFY_FROM` (e.g. enquiries@<domain>) and `NOTIFY_TO` (same inbox), and run `npm run deploy:api`.
- Custom domain later on Cloudflare (instead of Pages): set the real domain in `src/data/site.js`, build with `SITE_URL=https://<domain> BASE_PATH=/ CONTACT_ENDPOINT=/api/contact`, then `npx wrangler deploy` (same KV namespace). Optional secret `NOTIFY_WEBHOOK` forwards each enquiry.

### Where things are

- `src/data/site.js`: name, domain, description, nav.
- `src/styles/global.css`: design tokens (paper/ink, bronze accent, Newsreader + Geist + Geist Mono). `.ink` re-scopes the tokens dark for hero and closing bands.
- `src/components/Wing.astro`: the generated FIG. 01 wing drawing.
- `worker/index.js`: `/api/contact` (validation, honeypot, rate limit, KV store, optional webhook).
- `docs/STRATEGY.md`: positioning, commercial model, open decisions.

Copy rules: no invented clients, numbers, testimonials or logos; no durations, fees or volume language.
