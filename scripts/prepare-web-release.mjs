import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const release = path.join('D:/Backups/AluSathi', `web-release-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const source = path.join(release, 'source');
const files = ['src', 'public', 'api', 'package.json', 'package-lock.json', 'index.html', 'vite.config.ts', 'vercel.json', '.vercelignore', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'tailwind.config.ts', 'postcss.config.js', 'components.json'];
await mkdir(source, { recursive: true });
for (const file of files) await cp(path.join(root, file), path.join(source, file), { recursive: true, dereference: false, errorOnExist: true, force: false });
await mkdir(path.join(source, '.vercel'));
await cp(path.join(root, '.vercel/project.json'), path.join(source, '.vercel/project.json'));
await cp(path.join(root, 'dist'), path.join(release, 'site'), { recursive: true });
const manifest = [];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function verify(folder, prefix = '') {
  for (const item of await readdir(path.join(folder, prefix), { withFileTypes: true })) {
    const relative = path.join(prefix, item.name);
    assert(!item.isSymbolicLink(), `Release must not contain links: ${relative}`);
    assert(!/^\.env/i.test(item.name), 'Environment files must not enter release backups');
    if (item.isDirectory()) await verify(folder, relative);
    else {
      const bytes = await readFile(path.join(folder, relative));
      const original = folder === source ? relative : path.join('dist', relative);
      assert.equal(hash(bytes), hash(await readFile(path.join(root, original))), `Backup mismatch: ${relative}`);
      manifest.push({ file: path.relative(release, path.join(folder, relative)).replaceAll('\\', '/'), bytes: bytes.length, sha256: hash(bytes) });
    }
  }
}
await verify(source); await verify(path.join(release, 'site'));
await writeFile(path.join(release, 'sha256-manifest.json'), JSON.stringify(manifest, null, 2));
await writeFile(path.join(release, 'RECOVERY.txt'), 'Web release backup only. source/ contains the buildable website source; site/ contains its checked production build. sha256-manifest.json verifies every file. Environment secrets, user browser data, cloud database records and native app projects are excluded. Restore account/provider configuration separately. Keep existing Vercel deployments for instant rollback.\n');
console.log(JSON.stringify({ release, source, files: manifest.length, verified: true }));
