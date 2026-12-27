// Builds the game into dist: turns the TypeScript in src into JavaScript, file for file, and copies the rest next to it.
// What is in dist afterwards is the whole site. A type error stops the build.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)),
  dist = join(root, 'dist'),
  tsc = join(root, 'node_modules/typescript/bin/tsc');
if (!existsSync(tsc)) {
  console.error('TypeScript is not installed. Run `npm install` once, then try again.');
  process.exit(1);
}
rmSync(dist, { recursive: true, force: true });
const { status } = spawnSync(process.execPath, [tsc, '--project', root], { stdio: 'inherit' });
if (status !== 0) process.exit(1);
for (const file of ['index.html', 'style.css', 'icon.svg'])
  copyFileSync(join(root, file), join(dist, file));
