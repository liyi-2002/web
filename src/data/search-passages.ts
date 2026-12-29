import { htmlToHast, type HastNode } from 'satteri';
import type { SearchPassage } from '../scripts/search-index';

const blockTags = new Set(['p', 'div', 'section', 'blockquote', 'li', 'pre', 'br', 'td', 'th', 'tr', 'figcaption', 'dt', 'dd']);
const skippedTags = new Set(['style', 'script', 'template', 'noscript']);
const compact = (text: string) => text.replace(/\s+/gu, ' ').trim();

/** Read the final HTML so duplicate headings, inline code and custom IDs match the article. */
export function getSearchPassages(html: string): SearchPassage[] {
	let current: SearchPassage = { heading: '', anchor: '', text: '' };
	const passages = [current];

	function visit(node: HastNode) {
		if (node.type === 'text') {
			current.text += node.value;
			return;
		}
		if (node.type === 'root') {
			node.children.forEach(visit);
			return;
		}
		if (node.type !== 'element' || skippedTags.has(node.tagName) || node.properties.hidden) return;
		const { id, alt } = node.properties;
		if (/^h[1-6]$/.test(node.tagName) && typeof id === 'string' && id) {
			current = { heading: '', anchor: id, text: '' };
			passages.push(current);
			node.children.forEach(visit);
			current.heading = compact(current.text);
			current.text = '';
			return;
		}
		if (node.tagName === 'img' && typeof alt === 'string') current.text += ' ' + alt + ' ';
		const gap = blockTags.has(node.tagName) ? ' ' : '';
		current.text += gap;
		node.children.forEach(visit);
		current.text += gap;
	}

	visit(htmlToHast(html, { fragment: true }));
	for (const passage of passages) passage.text = compact(passage.text);
	return passages.filter(passage => passage.heading || passage.text);
}
