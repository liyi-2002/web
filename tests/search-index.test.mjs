import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSearchIndex, searchSuggestions } from '../src/scripts/search-index.ts';

const article = {
	id: 'sharing/rna-seq', section: 'sharing', title: 'RNA-seq 分析流程', catalogTitle: '转录组速查',
	description: '样本质控与差异表达', tags: ['生信组学'], href: '/sharing/rna-seq/',
	passages: [
		{ heading: '1. 准备样本', anchor: '1-准备样本', text: '检查样本后可交给 DESeq2。' },
		{ heading: '2. 差异表达', anchor: '2-差异表达', text: '使用 DESeq2。' },
		{ heading: 'A. DESeq2', anchor: 'a-deseq2', text: 'ﬃ RNA-seq '.repeat(40) + '最后比较 log2FoldChange 与校正 P 值。' },
	],
};
const photo = {
	id: 'photography/photo', section: 'photography', title: '山野', tags: ['风光'],
	description: '采样后的风景', href: '/images/photo.webp',
};
const run = (query, entries = [article, photo]) => searchSuggestions(buildSearchIndex(entries), query).suggestions;

test('titles, catalogue aliases and tags return the article and accept technical spellings', () => {
	for (const query of ['RNAseq', 'ＲＮＡ‑ＳＥＱ', 'rna seq 流程', '转录组速查', '生信组学']) {
		assert.deepEqual(run(query), [{ entry: article }]);
	}
	assert.deepEqual(run('风光'), [{ entry: photo }]);
});

test('the closest matching heading outranks mentions in other sections and in the description', () => {
	for (const [query, expected] of [['DESEQ2', article.passages[2]], ['差异表达', article.passages[1]]]) {
		assert.deepEqual(run(query), [{
			entry: article,
			passage: { heading: expected.heading, anchor: expected.anchor, snippet: expected.heading },
		}]);
	}
	const heading = 'A. DESeq2：估计处理效应并做样本 PCA';
	const withNumberedHeading = { ...article, passages: [{ ...article.passages[2], heading }] };
	assert.equal(run(heading, [withNumberedHeading])[0].passage.snippet, heading);
});

test('body hits retain original spelling and are visible near the beginning of the excerpt', () => {
	const [{ passage }] = run('转录组速查 log2foldchange');
	assert.equal(passage.anchor, 'a-deseq2');
	assert.ok(passage.snippet.indexOf('log2FoldChange') >= 0);
	assert.ok(passage.snippet.indexOf('log2FoldChange') <= 11);
	assert.deepEqual(run('log2foldchange 不存在'), []);
});

test('an equally relevant section with an anchor wins over the introductory text', () => {
	const withIntro = { ...article, passages: [
		{ heading: '', anchor: '', text: 'HISAT2 会生成参考索引。' },
		{ heading: '比对软件的参考索引', anchor: '比对软件的参考索引', text: 'HISAT2 使用其自有的参考索引。' },
	] };
	assert.equal(run('hisat2', [withIntro])[0].passage.anchor, '比对软件的参考索引');
});

test('each article gets one suggestion, with direct title hits before section hits', () => {
	const other = { ...article, id: 'sharing/other', title: 'DESeq2 入门' };
	const results = run('DESeq2', [article, other]);
	assert.deepEqual(results.map(({ entry }) => entry.id), [other.id, article.id]);
	assert.equal(results[0].passage, undefined);
	assert.deepEqual(run('　   '), []);
});

test('only visible results need excerpts, while the count includes every match', () => {
	const reads = new Set();
	const entries = Array.from({ length: 8 }, (_, i) => ({
		...article, id: `notes/${i}`, date: `2026-01-0${i + 1}`,
		passages: [{
			heading: '远方', anchor: '远方',
			get text() { reads.add(i); return '桥头的柳树。'; },
		}],
	}));
	const index = buildSearchIndex([...entries, photo]);
	reads.clear();
	const { total, suggestions } = searchSuggestions(index, '柳树', 6);
	assert.equal(total, 8);
	assert.deepEqual(suggestions.map(({ entry }) => entry.id), entries.slice(2).reverse().map(entry => entry.id));
	assert.ok(suggestions.every(({ passage }) => passage.snippet === '桥头的柳树。'));
	assert.deepEqual(reads, new Set([2, 3, 4, 5, 6, 7]));
});
