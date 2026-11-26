// List enquiries received through the website, newest first.
// Usage: npm run enquiries            (all)
//        npm run enquiries -- 5       (latest 5)
import { execFileSync } from 'node:child_process';

const NS = 'bcbb8cebb4ba49e299443d12c40ff41a';
const WRANGLER = ['node_modules/wrangler/bin/wrangler.js'];
const run = (args) => execFileSync(process.execPath, [...WRANGLER, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const limit = Number(process.argv[2]) || Infinity;
const keys = JSON.parse(run(['kv', 'key', 'list', '--namespace-id', NS, '--prefix', 'enq:', '--remote']))
  .map((k) => k.name)
  .sort()
  .reverse()
  .slice(0, limit);

if (!keys.length) {
  console.log('No enquiries yet.');
  process.exit(0);
}
for (const key of keys) {
  const e = JSON.parse(run(['kv', 'key', 'get', key, '--namespace-id', NS, '--remote']));
  console.log(`\n${e.received}  ${e.name}, ${e.role || 'no title'} at ${e.company}`);
  console.log(`  ${e.email}${e.phone ? '  ' + e.phone : ''}  ·  interest: ${e.interest || 'n/a'}  ·  ${e.country || ''}`);
  console.log(`  ${e.message.replace(/\s+/g, ' ')}`);
}
console.log(`\n${keys.length} enquir${keys.length === 1 ? 'y' : 'ies'}.`);
