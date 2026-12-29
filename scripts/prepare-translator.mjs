import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

// Only the translation route needs these files. Keep them out of public/.
const runtime = new URL('../node_modules/@browsermt/bergamot-translator/worker/', import.meta.url);
const output = new URL('../translation-runtime/', import.meta.url);
// Vercel keeps .next/cache between builds. Local builds reuse the runtime files.
const hosted = process.env.VERCEL === '1' || process.env.GITHUB_ACTIONS === 'true';
const packs = hosted ? new URL('../.next/cache/translation/', import.meta.url) : output;
await mkdir(output, { recursive: true });
if (hosted) await mkdir(packs, { recursive: true });

// Bergamot 0.4.9 uses require() in its Node worker even in an ESM project.
// Pass the file URL directly to fs so drive letters and escaped paths work.
const worker = await readFile(new URL('translator-worker.js', runtime), 'utf8');
if (!worker.includes('readFile(url.pathname)')) throw new Error('Check the Bergamot Node adapter');
await writeFile(new URL('translator-worker.cjs', output), worker.replace('readFile(url.pathname)', 'readFile(url)'));
for (const file of ['bergamot-translator-worker.js', 'bergamot-translator-worker.wasm']) {
  await copyFile(new URL(file, runtime), new URL(file, output));
}

// Firefox Translations 2.2, pinned from the Mozilla Remote Settings translations-models collection.
const cdn = 'https://firefox-settings-attachments.cdn.mozilla.net/main-workspace/translations-models/';
const models = {
  enar: {
    model: ['e282aa49-a77e-466e-b1b7-f98f34a9ea58.bin', 'ae659d7045fc2e5d6ba50583586a5d94ee4358d92c019847e37b57a0e627faa8'],
    lex: ['d821aec4-485b-4747-b643-6e63cda5117d.bin', '2b7194817c5dd9225ca90c0d908cc92e1d6d1f45625781a5feb037ac568d6a61'],
    vocab: ['793d9667-7929-4375-855d-96bbed2f113d.spm', '8d93c54aa5e2044c416ec680b5ff9af0227bd698521666e8b1a1ea1b041fbae8'],
  },
  aren: {
    model: ['d66f948a-452f-45d4-adc1-e9cb9acb8766.bin', '7b7af0282dc5f4d8805b9a298c2fa828967e3f09ca10f1942ebeea0b2cfc12fa'],
    lex: ['856e509e-56c6-4b05-ab20-acd66650eaf0.bin', '4b45f14dbea40d368093a13563fc1ca48457ee70c1291c82b206f3baff210081'],
    vocab: ['2dc6ab68-1f3e-4149-9c7c-d3dc1e6f70c3.spm', '51b4ee3f828d10015464523d0b4f5a6c086b0b2a9bde716a581001cf6c260366'],
  },
};

async function preparePack(name, file, expectedSha256Hash) {
  const target = new URL(hosted ? file : name, packs);
  const valid = (bytes) => createHash('sha256').update(bytes).digest('hex') === expectedSha256Hash;
  const cached = await readFile(target).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!cached || !valid(cached)) {
    const bytes = await download(file);
    if (!valid(bytes)) throw new Error(`Invalid checksum for ${file}`);
    await writeFile(target, bytes);
  }
  if (hosted) await copyFile(target, new URL(name, output));
}

async function download(file) {
  // Each direction includes a 32 MB model. Only time out a stalled transfer.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const idle = setTimeout(() => controller.abort(), 90_000);
    try {
      console.log(`Downloading translation asset ${file} (attempt ${attempt})`);
      const response = await fetch(cdn + file, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const chunks = [];
      for await (const chunk of response.body) {
        idle.refresh();
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } catch (cause) {
      if (attempt === 2) throw new Error(`Cannot download translation asset ${file}`, { cause });
      console.warn(`Retrying ${file} after ${cause.message}`);
    } finally {
      clearTimeout(idle);
    }
  }
}

for (const [pair, parts] of Object.entries(models)) {
  for (const [part, [file, hash]] of Object.entries(parts)) {
    await preparePack(`${pair}.${part}`, file, hash);
  }
}
