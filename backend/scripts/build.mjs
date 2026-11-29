import { mkdir, rm, lstat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = new URL('../dist/', import.meta.url);
const target = fileURLToPath(output);
if (dirname(resolve(target)) !== resolve(root) || resolve(target) !== resolve(root, 'dist')) throw new Error('Unexpected build directory.');
const existing = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
if (existing?.isSymbolicLink()) throw new Error('Build directory must not be a symlink.');
await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
await mkdir(output, { recursive: true });
await build({
  entryPoints: [fileURLToPath(new URL('../src/handler.js', import.meta.url))],
  outfile: resolve(target, 'handler.mjs'),
  bundle: true, platform: 'node', target: 'node24', format: 'esm', minify: true,
  banner: { js: "import { createRequire as nodeCreateRequire } from 'node:module'; const require = nodeCreateRequire(import.meta.url);" },
});
console.log(`Lambda build ready at ${root}dist (no environment or credential files copied).`);
