import { promises as fsPromises } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Production-build smoke check (Sprint 9). Run after `npm run build`:
 * verifies the build output exists and that no JavaScript chunk exceeds
 * the 500 kB Vite warning threshold (the pre-existing >500 kB single
 * chunk that Sprint 9 fixed with route-level code-splitting).
 *
 * Usage: `node scripts/build-smoke-check.mjs` (exit 1 on failure).
 */
const MAX_CHUNK_KB = 500;
const MAX_ENTRY_KB = 300;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const distDir = join(scriptDir, '..', 'dist');
const assetsDir = join(distDir, 'assets');

async function checkBuild() {
  const failures = [];
  const notes = [];

  try {
    await fsPromises.access(join(distDir, 'index.html'));
  } catch {
    failures.push('dist/index.html is missing — the build did not produce an entry page');
  }

  let assetFiles = [];
  try {
    assetFiles = await fsPromises.readdir(assetsDir);
  } catch {
    failures.push('dist/assets/ is missing — the build produced no JavaScript');
  }

  const jsFiles = assetFiles.filter((fileName) => fileName.endsWith('.js'));
  if (jsFiles.length === 0) {
    failures.push('no JavaScript chunks found in dist/assets/');
  }

  for (const fileName of jsFiles) {
    const filePath = join(assetsDir, fileName);
    const stats = await fsPromises.stat(filePath);
    const sizeKb = stats.size / 1024;
    notes.push(`${fileName}: ${sizeKb.toFixed(2)} kB`);
    if (sizeKb > MAX_CHUNK_KB) {
      failures.push(`${fileName} is ${sizeKb.toFixed(2)} kB — over the ${MAX_CHUNK_KB} kB chunk budget`);
    }
    if (fileName.startsWith('index-') && sizeKb > MAX_ENTRY_KB) {
      failures.push(`entry chunk ${fileName} is ${sizeKb.toFixed(2)} kB — over the ${MAX_ENTRY_KB} kB entry budget`);
    }
  }

  for (const note of notes.sort()) {
    console.log(`  ${note}`);
  }
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`SMOKE CHECK FAILED: ${failure}`);
    }
    process.exit(1);
  }
  console.log('Build smoke check passed.');
}

await checkBuild();
