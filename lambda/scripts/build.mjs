import { mkdir, rm, lstat, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = resolve(root, 'dist');
if (dirname(target) !== resolve(root)) throw new Error('Unexpected build directory.');
const existing = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
if (existing?.isSymbolicLink()) throw new Error('Build directory must not be a symlink.');
await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
await mkdir(target, { recursive: true });
await build({
  entryPoints: [resolve(root, 'src/handler.js')], outfile: resolve(target, 'handler.mjs'),
  bundle: true, platform: 'node', target: 'node24', format: 'esm', minify: true, external: ['sharp'],
  banner: { js: "import { createRequire as nodeCreateRequire } from 'node:module'; const require = nodeCreateRequire(import.meta.url);" },
});
// Use a separate lockfile for the Linux deployment package. npm ci must install
// its optional Linux x64/glibc packages, even when this build runs on Windows.
const source = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
await writeFile(resolve(target, 'package.json'), JSON.stringify({ name: 'placeup-photo-runtime', version: source.version, private: true, type: 'module', dependencies: { sharp: source.dependencies.sharp } }, null, 2));
await copyFile(resolve(root, 'runtime-package-lock.json'), resolve(target, 'package-lock.json'));
console.log('Processor bundle ready. Install Linux runtime with the documented npm ci command before Terraform plans.');
