// Run by .github/workflows/release.yml before building (from the repository root).
//
// 1. A release tag must match the version in every manifest. Otherwise installed copies
//    would see the new tag but be offered a package with the old version.
// 2. Turns on signed updater packages when the updater key is configured. This stays out
//    of tauri.conf.json so local builds do not need the private key.
import { readFileSync, writeFileSync } from 'node:fs';

const CONF = 'crates/calm-app/tauri.conf.json';
const conf = JSON.parse(readFileSync(CONF, 'utf8'));

const versions = {
  [CONF]: conf.version,
  'Cargo.toml': readFileSync('Cargo.toml', 'utf8').match(/^version = "(.+)"/m)?.[1],
  'frontend/package.json': JSON.parse(readFileSync('frontend/package.json', 'utf8')).version,
};
const tag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : null;
if (tag) {
  for (const [file, version] of Object.entries(versions)) {
    if (tag !== `v${version}` && !tag.startsWith(`v${version}-`)) {
      fail(`Tag ${tag} does not match version ${version} in ${file}.`);
    }
  }
}

const pubkey = conf.plugins?.updater?.pubkey;
if (!pubkey) {
  console.log('::warning::No updater key yet (see README, "Automatic updates"): users will have to update by hand.');
} else if (!process.env.TAURI_SIGNING_PRIVATE_KEY) {
  if (tag) fail('tauri.conf.json has an updater key but the secret TAURI_SIGNING_PRIVATE_KEY is missing.');
  console.log('::warning::TAURI_SIGNING_PRIVATE_KEY is missing; building without updater packages.');
} else if (process.env.UPDATER_PACKAGES === 'true') {
  conf.bundle.createUpdaterArtifacts = true;
  writeFileSync(CONF, JSON.stringify(conf, null, 2) + '\n');
  console.log('Signed updater packages: on');
}

function fail(message) {
  console.log(`::error::${message}`);
  process.exit(1);
}
