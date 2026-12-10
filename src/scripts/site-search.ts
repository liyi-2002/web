import { buildSearchIndex, searchSuggestions, searchSectionLabels, type SearchEntry, type SearchPassage } from './search-index';

function isPassage(value: unknown): value is SearchPassage {
	if (!value || typeof value !== 'object') return false;
	const passage = value as Partial<SearchPassage>;
	return typeof passage.heading === 'string' && typeof passage.anchor === 'string' && typeof passage.text === 'string';
}

function isSearchEntry(value: unknown): value is SearchEntry {
	if (!value || typeof value !== 'object') return false;
	const entry = value as Partial<SearchEntry>;
	return typeof entry.id === 'string' && typeof entry.title === 'string'
		&& typeof entry.description === 'string' && typeof entry.href === 'string'
		&& (entry.catalogTitle === undefined || typeof entry.catalogTitle === 'string')
		&& (entry.passages === undefined || Array.isArray(entry.passages) && entry.passages.every(isPassage))
		&& (entry.date === undefined || typeof entry.date === 'string')
		&& (entry.section === 'sharing' || entry.section === 'notes' || entry.section === 'photography')
		&& Array.isArray(entry.tags) && entry.tags.every(tag => typeof tag === 'string');
}

const suggestionLimit = 6;

class SiteSearch extends HTMLElement {
	private cleanup?: () => void;

	connectedCallback() {
		if (this.cleanup) return;
		const input = this.querySelector<HTMLInputElement>('[data-search-input]');
		const panel = this.querySelector<HTMLElement>('[data-search-panel]');
		const results = this.querySelector<HTMLUListElement>('[data-search-results]');
		const empty = this.querySelector<HTMLElement>('[data-search-empty]');
		const status = this.querySelector<HTMLElement>('[data-search-status]');
		if (!input || !panel || !results || !empty || !status) return;

		let entries: SearchEntry[] = [];
		try {
			const parsed: unknown = JSON.parse(this.querySelector('[data-search-index]')?.textContent || '[]');
			if (Array.isArray(parsed)) entries = parsed.filter(isSearchEntry).filter(entry => {
				try { return ['http:', 'https:'].includes(new URL(entry.href, location.href).protocol); } catch { return false; }
			});
		} catch { /* Leave the empty state available if the index cannot be read. */ }
		let index = buildSearchIndex(entries);
		const contentURL = this.dataset.searchContent;
		let contentState: 'idle' | 'loading' | 'ready' | 'failed' = contentURL ? 'idle' : 'ready';
		let retryAfter = 0;
		const controller = new AbortController();
		const { signal } = controller;
		const shortcut = this.querySelector<HTMLElement>('[data-search-shortcut]');
		if (shortcut) shortcut.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';

		let options: HTMLAnchorElement[] = [];
		let active = -1;
		let lastQuery = '';
		let composing = false;

		const close = () => {
			panel.hidden = true;
			input.setAttribute('aria-expanded', 'false');
			input.removeAttribute('aria-activedescendant');
			if (active >= 0) options[active].setAttribute('aria-selected', 'false');
			active = -1;
			lastQuery = '';
			status.textContent = '';
		};

		const render = (refresh = false) => {
			const query = input.value.trim();
			if (composing || document.activeElement !== input || !query) { close(); return; }
			const sameQuery = !panel.hidden && query === lastQuery;
			if (sameQuery && !refresh) return;
			const selected = sameQuery ? options[active] : undefined;
			const matches = searchSuggestions(index, query);
			const fragment = document.createDocumentFragment();
			active = -1;
			input.removeAttribute('aria-activedescendant');
			options = matches.slice(0, suggestionLimit).map(({ entry, passage }, position) => {
				const row = document.createElement('li');
				row.setAttribute('role', 'presentation');
				const link = document.createElement('a');
				link.id = `${results.id}-option-${position}`;
				link.className = 'search-result';
				link.href = entry.href;
				link.tabIndex = -1;
				link.dataset.searchResult = entry.id;
				link.dataset.section = entry.section;
				link.setAttribute('role', 'option');
				link.setAttribute('aria-selected', 'false');
				const title = document.createElement('span');
				title.className = 'search-result__title';
				title.textContent = entry.title;
				link.append(title);
				const section = searchSectionLabels[entry.section];
				link.setAttribute('aria-label', `${entry.title}，${section}`);
				if (passage) {
					link.hash = encodeURIComponent(passage.anchor || 'article-body-start');
					const snippet = document.createElement('span');
					snippet.className = 'search-result__snippet';
					snippet.textContent = passage.snippet || passage.heading;
					link.append(snippet);
					link.setAttribute('aria-label', `${entry.title}，${section}，${passage.heading || '正文'}`);
				}
				row.append(link);
				fragment.append(row);
				return link;
			});
			results.replaceChildren(fragment);
			if (selected) active = options.findIndex(option => option.dataset.searchResult === selected.dataset.searchResult);
			if (active >= 0) {
				options[active].setAttribute('aria-selected', 'true');
				input.setAttribute('aria-activedescendant', options[active].id);
				options[active].scrollIntoView({ block: 'nearest', inline: 'nearest' });
			} else panel.scrollTop = 0;
			const emptyMessage = contentState === 'loading' ? '正在搜索正文…'
				: contentState === 'failed' ? '未匹配到文章信息，正文搜索暂不可用。' : '没有找到相关内容';
			empty.textContent = emptyMessage;
			empty.hidden = matches.length > 0;
			panel.hidden = false;
			input.setAttribute('aria-expanded', 'true');
			status.textContent = matches.length ? `找到 ${matches.length} 条结果${matches.length > suggestionLimit ? '，显示前 6 条' : ''}。` : emptyMessage;
			lastQuery = query;
		};

		const loadContent = async () => {
			if (!contentURL || contentState === 'ready' || contentState === 'loading' || Date.now() < retryAfter) return;
			contentState = 'loading';
			if (!panel.hidden) render(true);
			try {
				const response = await fetch(contentURL, { signal });
				if (!response.ok) throw new Error('Search content unavailable');
				const payload: unknown = await response.json();
				if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid search content');
				if (signal.aborted) return;
				const bodies = payload as Record<string, unknown>;
				index = buildSearchIndex(entries.map(entry => {
					const passages = bodies[entry.id];
					if (!Array.isArray(passages) || !passages.every(isPassage) || entry.section === 'photography'
						|| new URL(entry.href, location.href).origin !== location.origin) return entry;
					return { ...entry, passages };
				}));
				contentState = 'ready';
			} catch {
				if (signal.aborted) return;
				contentState = 'failed';
				retryAfter = Date.now() + 5000;
			}
			if (!panel.hidden) render(true);
		};
		const search = () => {
			void loadContent();
			render();
		};
		input.addEventListener('focus', () => { retryAfter = 0; search(); }, { signal });
		input.addEventListener('click', search, { signal });
		input.addEventListener('input', search, { signal });
		input.addEventListener('compositionstart', () => { composing = true; close(); }, { signal });
		input.addEventListener('compositionend', () => { composing = false; render(); }, { signal });
		input.addEventListener('keydown', event => {
			if (composing || event.isComposing || event.keyCode === 229) return;
			if (event.key === 'Tab') { close(); return; }
			if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
			if (event.key === 'Escape' && !panel.hidden) {
				event.preventDefault();
				close();
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				render();
				if (panel.hidden || !options.length) return;
				event.preventDefault();
				if (active >= 0) options[active].setAttribute('aria-selected', 'false');
				if (event.key === 'ArrowDown') active = (active + 1) % options.length;
				else active = active <= 0 ? options.length - 1 : active - 1;
				const option = options[active];
				option.setAttribute('aria-selected', 'true');
				input.setAttribute('aria-activedescendant', option.id);
				option.scrollIntoView({ block: 'nearest', inline: 'nearest' });
			} else if (event.key === 'Enter' && !panel.hidden && options.length) {
				event.preventDefault();
				options[Math.max(0, active)].click();
			}
		}, { signal });
		// Keep DOM focus in the field while a result is clicked or opened in a new tab.
		results.addEventListener('mousedown', event => {
			if (event.button === 0 && event.target instanceof Element && event.target.closest('a')) event.preventDefault();
		}, { signal });
		results.addEventListener('click', event => {
			const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-search-result]') : null;
			if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
			close();
			if (link.dataset.section !== 'photography') return;
			const selected = new CustomEvent('folio:select-entry', {
				cancelable: true, detail: { id: link.dataset.searchResult, section: link.dataset.section },
			});
			if (!document.dispatchEvent(selected)) event.preventDefault();
		}, { signal });

		this.addEventListener('focusout', event => {
			if (!(event.relatedTarget instanceof Node && this.contains(event.relatedTarget))) close();
		}, { signal });
		document.addEventListener('pointerdown', event => {
			if (!panel.hidden && event.target instanceof Node && !this.contains(event.target)) close();
		}, { signal });
		document.addEventListener('keydown', event => {
			if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k'
				|| event.defaultPrevented || composing || event.isComposing || document.querySelector('dialog[open]')) return;
			event.preventDefault();
			input.focus({ preventScroll: true });
			input.select();
			search();
		}, { signal });
		window.addEventListener('pagehide', close, { signal });
		this.cleanup = () => { controller.abort(); close(); };
		if (document.activeElement === input) search();
	}

	disconnectedCallback() { this.cleanup?.(); this.cleanup = undefined; }
}

if (!customElements.get('site-search')) customElements.define('site-search', SiteSearch);
