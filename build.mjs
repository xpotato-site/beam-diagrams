import { copyFile, mkdir } from 'node:fs/promises';

const src = new URL('./src/', import.meta.url);
const dest = new URL('./dist/beam-reactions/', import.meta.url);
await mkdir(dest, { recursive: true });
for (const name of ['index.html', 'style.css', 'main.mjs', 'model.mjs']) {
  await copyFile(new URL(name, src), new URL(name, dest));
}
