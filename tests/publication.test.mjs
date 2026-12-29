import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'astro';
import sharp from 'sharp';

test('unpublishing removes pages, search results and draft-only assets on a cached build', async t => {
	const project = fileURLToPath(new URL('../', import.meta.url));
	const cache = join(project, '.astro');
	await mkdir(cache, { recursive: true });
	const root = await mkdtemp(join(cache, 'publication-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	const src = join(root, 'src');
	const dist = join(root, 'dist');
	const read = path => readFile(join(dist, path), 'utf8');
	await cp(join(project, 'astro.config.mjs'), join(root, 'astro.config.mjs'));
	await cp(join(project, 'src'), src, {
		recursive: true,
		filter: path => ![join(project, 'src/content'), join(project, 'src/assets')].includes(path),
	});
	for (const directory of ['assets', 'content/blog', 'content/photography']) {
		await mkdir(join(src, directory), { recursive: true });
	}
	for (const [i, name] of ['cover', 'inline', 'photo', 'shared'].entries()) {
		await sharp({ create: { width: 80 + i, height: 64, channels: 3, background: '#385072' } })
			.png().toFile(join(src, 'assets', name + '.png'));
	}
	const post = (draft, image, cover = image) => [
		'---', 'title: Field notes', 'description: Sample', 'pubDate: 2026-01-01',
		'draft: ' + draft, 'heroImage: ../../assets/' + cover + '.png', '---',
		'## Field', '![Leaf veins](../../assets/' + image + '.png)',
	].join('\n');
	await writeFile(join(src, 'content/blog/keep.md'), post(false, 'shared'));
	for (const draft of [false, true]) {
		await writeFile(join(src, 'content/blog/retire.md'),
			post(draft, 'inline', 'cover') + '\n![Shared](../../assets/shared.png)');
		await writeFile(join(src, 'content/photography/sample.json'), JSON.stringify({
			title: 'Garden', image: '../../assets/photo.png', date: '2026-01-01', alt: 'Plants', draft,
		}));
		await build({ root, logLevel: 'error' });
		const assets = await readdir(join(dist, '_astro'));
		for (const name of ['cover', 'inline', 'photo', 'shared']) {
			assert.equal(assets.some(file => file.startsWith(name + '.')), !draft || name === 'shared', name);
		}
		assert.equal((await readdir(join(dist, 'notes'))).includes('retire'), !draft);
		assert.equal((await read('rss.xml')).includes('/notes/retire/'), !draft);
		assert.equal((await read('photography/index.html')).includes('Garden'), !draft);
		if (draft) assert.doesNotMatch(await read('photography/index.html'), /data-gallery-card|data-gallery-next/);
		const index = JSON.parse(await read('search-content.json'));
		assert.equal('notes/retire' in index, !draft);
		assert.ok(index['notes/keep'].some(passage => passage.text.includes('Leaf veins')));
	}
	for (const slug of ['bioinformatics-file-formats', 'chip-seq', 'evo-2', 'rna-seq']) {
		assert.match(await read('sharing/' + slug + '/index.html'), /url=\/sharing\//i);
	}
	await t.test('each entry point exposes only its current responsive backdrop before interaction', async () => {
		for (const [route, name] of Object.entries({
			'': 'sunlit-cat', 'sharing/': 'coastal-arch', 'notes/': 'coastal-arch', 'photography/': 'wooden-floor-slr',
		})) {
			const html = await read(route + 'index.html');
			const initial = html.replace(/<template\b[^>]*>.*?<\/template>/gs, '');
			const sources = [...initial.matchAll(/<(?:source|img)\b[^>]*?\s(?:srcset|src)="\/landscape\/([^"]+)"/g)];
			assert.deepEqual(sources.map(match => match[1]), [name + '-mobile.webp', name + '.webp'], route);
			assert.ok(initial.includes('href="#' + (route ? 'chapters' : 'profile') + '"'));
		}
	});
});
