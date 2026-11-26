// One place for facts that appear on many pages.
// Hosting: the default build targets GitHub Pages (https://debarunkarmakar.github.io/daedalus/).
// For a custom domain on Cloudflare, build with SITE_URL=https://<domain> BASE_PATH=/ CONTACT_ENDPOINT=/api/contact
const env = typeof process !== 'undefined' ? process.env : {};

export const SITE = {
  name: 'Daedalus',
  origin: env.SITE_URL || 'https://debarunkarmakar.github.io',
  base: env.BASE_PATH || '/daedalus',
  // Where the contact form posts. Empty means no form backend on this host (GitHub Pages is static).
  contactEndpoint: env.CONTACT_ENDPOINT || '',
  // Public Turnstile site key (bot check on the contact form). Empty means no check.
  turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
  tagline: 'Industrial AI, engineered to hold.',
  description:
    'Daedalus rebuilds the operating core of industrial companies, the systems where their know-how and data live, and puts AI to work inside it.',
  city: 'Pune, India',
  founder: 'Debarun Karmakar',
};

// Full public URL of the site root, always ending in "/".
SITE.url = SITE.origin.replace(/\/$/, '') + (SITE.base === '/' ? '/' : SITE.base.replace(/\/?$/, '/'));

export const NAV = [
  { href: '/what-we-build/', label: 'Capabilities' },
  { href: '/work/', label: 'Work' },
  { href: '/approach/', label: 'Approach' },
  { href: '/about/', label: 'About' },
];
