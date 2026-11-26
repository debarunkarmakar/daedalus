import { SITE } from '../data/site.js';

const u = (p) => `${SITE.url}${p}`;

export const GET = () =>
  new Response(
    `# ${SITE.name}

> ${SITE.description}

Based in ${SITE.city}. Clients are industrial makers, distributors and plants in India.

## Pages
- [Capabilities](${u('/what-we-build/')}): one operating core and four capabilities. Digital front door (presence for engineers and AI search), Operating core (enquiry to installed base), AI agents (tenders, RFQs, quotes, documents; each measured on a labelled test set), Plant intelligence.
- [Sarvesh Analytics case](${u('/work/sarvesh-analytics/')}): digital front door, operating core, customer and vendor portals and a tender agent for a Pune gas analyser maker.
- [Approach](${u('/approach/')}): diagnose, rebuild, compound; how AI is measured; data ownership.
- [About](${u('/about/')}): why Daedalus exists and who builds it.
- [Contact](${u('/contact/')}): begin a conversation.
`,
    { headers: { 'content-type': 'text/plain; charset=utf-8' } },
  );
