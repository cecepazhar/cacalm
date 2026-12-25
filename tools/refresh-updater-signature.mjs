// Run by .github/workflows/sign-windows.yml after code signing changed the setup .exe.
// Writes the new updater signature into latest.json; without it every installed copy
// would (rightly) refuse the update.
//
//   node tools/refresh-updater-signature.mjs <latest.json> <setup.exe> <setup.exe.sig>
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const [manifestPath, exePath, sigPath] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const signature = readFileSync(sigPath, 'utf8').trim();
const name = basename(exePath);

let changed = 0;
for (const platform of Object.values(manifest.platforms)) {
  if (decodeURIComponent(new URL(platform.url).pathname).endsWith(`/${name}`)) {
    platform.signature = signature;
    changed++;
  }
}
if (!changed) {
  console.log(`::error::latest.json has no entry for ${name}`);
  process.exit(1);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`latest.json: ${changed} signature(s) refreshed for ${name}`);
