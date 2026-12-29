import type { ContentSection } from '../consts';

export type SearchPassage = { heading: string; anchor: string; text: string };
export type SearchEntry = {
	id: string;
	section: ContentSection;
	title: string;
	catalogTitle?: string;
	description: string;
	tags: string[];
	passages?: SearchPassage[];
	date?: string;
	href: string;
};
type SearchSuggestion = {
	entry: SearchEntry;
	passage?: { heading: string; anchor: string; snippet: string };
};

function normalizeSearch(value: string) {
	return value.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
		// Common spellings such as RNA-seq, RNA‑seq and RNAseq share a key.
		.replace(/([a-z0-9])[-‐‑‒–—−](?=[a-z0-9])/g, '$1')
		.replace(/\s+/g, ' ').trim();
}

export function buildSearchIndex(entries: SearchEntry[]) {
	return entries.map(entry => ({
		entry,
		titles: [entry.title, entry.catalogTitle ?? ''].map(normalizeSearch),
		tags: entry.tags.map(normalizeSearch),
		description: normalizeSearch(entry.description),
		passages: (entry.passages ?? []).map(source => {
			const heading = normalizeSearch(source.heading);
			const unnumberedHeading = heading.replace(/^(?:\d+(?:\.\d+)*|[a-z])\.\s+/, '');
			return { source, heading, unnumberedHeading, text: normalizeSearch(source.text) };
		}),
		date: entry.date ? Date.parse(entry.date) || 0 : 0,
	}));
}

type SearchIndex = ReturnType<typeof buildSearchIndex>;
type IndexedEntry = SearchIndex[number];
type IndexedPassage = IndexedEntry['passages'][number];
type Match = { score: number; passage?: IndexedPassage; bodyTerms?: string[] };

function phraseScore(text: string, phrase: string) {
	if (text === phrase) return 3;
	if (text.startsWith(phrase)) return 2;
	return text.includes(phrase) ? 1 : 0;
}

function bestMatch(item: IndexedEntry, phrase: string, terms: string[]): Match | undefined {
	const titleScore = Math.max(...item.titles.map(title => phraseScore(title, phrase)));
	if (titleScore) return { score: 100 + titleScore };
	const fields = [...item.titles, ...item.tags];
	const remaining = terms.filter(term => !fields.some(field => field.includes(term)));
	if (!remaining.length) return { score: item.tags.includes(phrase) ? 95 : 90 };

	const requiredInPassage = remaining.filter(term => !item.description.includes(term));
	let best: Match | undefined = requiredInPassage.length ? undefined : { score: 20 };
	for (const passage of item.passages) {
		const inHeading = (term: string) => passage.heading.includes(term);
		const inPassage = (term: string) => inHeading(term) || passage.text.includes(term);
		if (!requiredInPassage.every(inPassage)) continue;
		const coverage = remaining.filter(inPassage).length / remaining.length;
		if (!coverage) continue;
		const headingCoverage = remaining.filter(inHeading).length / remaining.length;
		const score = 15 + 20 * coverage + 20 * headingCoverage
			+ 7 * Math.max(phraseScore(passage.heading, phrase), phraseScore(passage.unnumberedHeading, phrase))
			+ (passage.text.includes(phrase) ? 3 : 0);
		const preferAnchoredMatch = score === best?.score && passage.source.anchor && !best.passage?.source.anchor;
		if (!best || score > best.score || preferAnchoredMatch) {
			best = { score, passage, bodyTerms: remaining.filter(term => !inHeading(term) && passage.text.includes(term)) };
		}
	}
	return best;
}

function originalOffset(content: string, hit: number) {
	// Locate the hit in the original spelling. Normalization can change offsets,
	// for example when the text before a match contains hyphens or ligatures.
	let low = 0;
	let high = content.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (normalizeSearch(content.slice(0, middle)).length < hit) low = middle + 1;
		else high = middle;
	}
	return low;
}

function snippet(passage: IndexedPassage, phrase: string, terms: string[]) {
	if (!terms.length) return passage.source.heading;
	const content = passage.source.text.replace(/\s+/g, ' ').trim();
	const fullMatch = passage.text.indexOf(phrase);
	const hit = fullMatch >= 0 ? fullMatch : Math.min(...terms.map(term => passage.text.indexOf(term)));
	const offset = content === passage.text ? hit : originalOffset(content, hit);
	const start = Math.max(0, offset - 8);
	const end = start + 90;
	// Keep UTF-16 surrogate pairs intact at the display boundaries.
	const excerpt = content.slice(start, end).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '').trim();
	return (start ? '…' : '') + excerpt + (end < content.length ? '…' : '');
}

export function searchSuggestions(index: SearchIndex, query: string, limit = index.length) {
	const phrase = normalizeSearch(query);
	if (!phrase) return { total: 0, suggestions: [] };
	const terms = [...new Set(phrase.split(' '))];
	const matches: { item: IndexedEntry; match: Match }[] = [];
	for (const item of index) {
		const match = bestMatch(item, phrase, terms);
		if (match) matches.push({ item, match });
	}
	matches.sort((a, b) => b.match.score - a.match.score || b.item.date - a.item.date
		|| a.item.entry.id.localeCompare(b.item.entry.id));
	const suggestions = matches.slice(0, limit).map(({ item, match }): SearchSuggestion => {
		const { entry } = item;
		if (!match.passage) return { entry };
		const { heading, anchor } = match.passage.source;
		return { entry, passage: { heading, anchor, snippet: snippet(match.passage, phrase, match.bodyTerms ?? []) } };
	});
	return { total: matches.length, suggestions };
}
