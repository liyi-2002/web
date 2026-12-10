import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
// Includes the template, the React renderer and helpers emitted into browser bundles.
const packages = [
  ['astro', 'LICENSE'],
  ['@astrojs/react', 'LICENSE'],
  ['@astrojs/react-renderer', 'LICENSE'],
  ['react', 'LICENSE'],
  ['react-dom', 'LICENSE'],
  ['scheduler', 'LICENSE'],
  ['three', 'LICENSE'],
  ['vite', 'LICENSE.md'],
  ['rolldown', 'LICENSE', 'THIRD-PARTY-LICENSE'],
];
const notices = await Promise.all(packages.map(async ([name, ...files]) => {
  const directory = resolve(root, 'node_modules', name);
  const info = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8'));
  const licenses = await Promise.all(files.map(file => readFile(resolve(directory, file), 'utf8')));
  const text = licenses.map(license => license.trim().replace(/[ \t]+$/gm, '')).join('\n\n');
  return `${name} ${info.version}\n${'='.repeat(64)}\n${text}`;
}));
// Astro's prebuilt island script embeds Babel helpers without installing their package.
const babelNotice = await readFile(new URL('./licenses/babel-helpers.txt', import.meta.url), 'utf8');
notices.push(babelNotice.trim().replace(/\r\n/g, '\n'));
const output = resolve(root, 'public/licenses/runtime-libraries.txt');
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `Third-party runtime notices\n\n${notices.join('\n\n')}\n`, 'utf8');
console.log('Updated runtime library notices.');
