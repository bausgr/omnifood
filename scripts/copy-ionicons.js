// Copies the Ionicons build from node_modules into public/vendor/ionicons (gitignored). On Vercel
// the CDN serves public/ and ignores express.static, so the icons must be there at build time.
// Locally the Express server serves them straight from node_modules, so this is not needed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'node_modules', 'ionicons', 'dist');
const to = path.join(root, 'public', 'vendor', 'ionicons');

fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
console.log(`Copied Ionicons to ${path.relative(root, to)}`);
