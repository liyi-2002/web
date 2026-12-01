import { enableCardDragging } from './tray-drag';
import { enableContentFolders } from './content-folder';

type Destination = { page: HTMLElement; url: URL };

function mountChapters(stage: HTMLElement) {
	const tray = stage.querySelector<HTMLElement>('[data-content-tray]')!;
	const pages = Array.from(tray.querySelectorAll<HTMLElement>('[data-page]'));
	const nav = Array.from(stage.querySelectorAll<HTMLAnchorElement>('.folio-nav a[data-folio-link]'));
	const status = stage.querySelector<HTMLElement>('[data-folio-status]');
	const dragging = enableCardDragging(tray);
	const gallery = enableContentFolders(tray);
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const motions: Animation[] = [];
	const hasOverlay = () => Boolean(document.querySelector('dialog[open]'));
	let current = pages.find(page => !page.hidden)!;
	let target: Destination | null = null;
	let pendingEntry: { section: string; id: string } | null = null;

	function destination(href: string): Destination | null {
		const url = new URL(href, location.href);
		const path = url.pathname.replace(/\/$/, '');
		const page = pages.find(item => item.dataset.href!.replace(/\/$/, '') === path);
		return url.origin === location.origin && page ? { page, url } : null;
	}

	function syncLocation(page: HTMLElement) {
		const key = page.dataset.page!;
		stage.dataset.chapter = key;
		if (document.body.dataset.chapter !== key) {
			document.body.dataset.chapter = key;
			document.dispatchEvent(new Event('folio:chapterchange'));
		}
		for (const link of nav) {
			if (destination(link.href)?.page === page) link.setAttribute('aria-current', 'page');
			else link.removeAttribute('aria-current');
		}
		document.title = page.dataset.title!;
		document.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title);
		for (const meta of document.querySelectorAll('meta[name="description"], meta[property="og:description"]')) {
			meta.setAttribute('content', page.dataset.description || '');
		}
		const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
		if (canonical) {
			canonical.href = new URL(page.dataset.href!, canonical.href).href;
			document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical.href);
		}
	}

	function revealHash(hash: string) {
		if (!hash) return;
		let id = hash.slice(1);
		try { id = decodeURIComponent(id); } catch { /* A literal percent sign is valid in an element ID. */ }
		document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
	}

	function revealEntry() {
		if (!pendingEntry || target || hasOverlay() || document.hidden || current.dataset.page !== pendingEntry.section) return;
		const id = pendingEntry.id;
		const link = Array.from(current.querySelectorAll<HTMLElement>('[data-editorial-index] a[data-entry-id]'))
			.find(item => item.dataset.entryId === id);
		if (link) {
			link.focus({ preventScroll: true });
			link.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		} else if (gallery.select(pendingEntry.section, id)) {
			current.querySelector('[data-gallery-viewport]')?.scrollIntoView({ block: 'nearest' });
		} else return;
		pendingEntry = null;
	}

	function cancelMotions() {
		for (const motion of motions) {
			motion.onfinish = null;
			motion.cancel();
		}
		motions.length = 0;
	}

	function settle(next: Destination) {
		cancelMotions();
		current = next.page;
		target = null;
		for (const page of pages) {
			page.hidden = page !== current;
			page.inert = page !== current;
			page.setAttribute('aria-hidden', String(page !== current));
		}
		delete tray.dataset.transitioning;
		tray.removeAttribute('aria-busy');
		dragging.reflow(current);
		if (hasOverlay()) gallery.pause();
		else gallery.refresh();
		if (status) status.textContent = current.dataset.label || '';
		revealHash(next.url.hash);
		revealEntry();
	}

	function navigate(next: Destination, push: boolean) {
		if (push && next.url.href !== location.href) history.pushState(history.state, '', next.url);
		if (target?.page === next.page) {
			target = next;
			return;
		}
		if (!target && current === next.page) {
			revealHash(next.url.hash);
			revealEntry();
			return;
		}

		const direction = Math.sign(pages.indexOf(next.page) - pages.indexOf(target?.page ?? current));
		// Read the on-screen poses before cancelling an interrupted transition.
		const visible = new Map<HTMLElement, Keyframe>();
		for (const page of pages) {
			if (page.hidden) continue;
			const style = getComputedStyle(page);
			if (Number(style.opacity) > .001) visible.set(page, { opacity: style.opacity, transform: style.transform });
		}
		cancelMotions();
		dragging.cancel();
		gallery.pause();
		target = next;
		syncLocation(next.page);
		if (pages.some(page => page.contains(document.activeElement))) {
			nav.find(link => link.hasAttribute('aria-current'))?.focus({ preventScroll: true });
		}
		tray.dataset.transitioning = '';
		tray.setAttribute('aria-busy', 'true');
		for (const page of pages) {
			page.hidden = page !== next.page && !visible.has(page);
			page.inert = true;
			page.setAttribute('aria-hidden', 'true');
		}
		if (push && !next.url.hash && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
		if (document.hidden || typeof next.page.animate !== 'function') {
			settle(next);
			return;
		}

		const shift = reduced.matches ? 0 : direction * Math.min(64, tray.clientWidth * .055);
		const duration = reduced.matches ? 160 : 430;
		const easing = 'cubic-bezier(.22,.72,.24,1)';
		for (const [page, pose] of visible) {
			if (page === next.page) continue;
			motions.push(page.animate([pose, { opacity: 0, transform: `translateX(${-shift * .55}px)` }], {
				duration: duration * .73, easing, fill: 'both',
			}));
		}
		const entrance = next.page.animate([
			visible.get(next.page) ?? { opacity: 0, transform: `translateX(${shift}px)` },
			{ opacity: 1, transform: 'none' },
		], { duration, easing, fill: 'both' });
		motions.push(entrance);
		entrance.onfinish = () => { if (target) settle(target); };
	}

	const events = new AbortController();
	const { signal } = events;
	document.addEventListener('click', event => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const element = event.target instanceof Element ? event.target : null;
		const photo = element?.closest<HTMLElement>('[data-open-photo]');
		if (photo?.dataset.openPhoto) {
			const open = new CustomEvent('folio:open-photo', { cancelable: true, detail: { id: photo.dataset.openPhoto } });
			if (!document.dispatchEvent(open)) event.preventDefault();
			return;
		}
		const link = element?.closest<HTMLAnchorElement>('a[data-folio-link][href]');
		if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
		const next = destination(link.href);
		if (!next) return;
		event.preventDefault();
		pendingEntry = null;
		navigate(next, true);
	}, { signal });
	document.addEventListener('folio:select-entry', event => {
		const detail = (event as CustomEvent<{ section?: string; id?: string }>).detail;
		if (typeof detail?.section !== 'string' || typeof detail.id !== 'string') return;
		const page = pages.find(item => item.dataset.page === detail.section);
		if (!page || !Array.from(page.querySelectorAll<HTMLElement>('[data-entry-id]')).some(item => item.dataset.entryId === detail.id)) return;
		event.preventDefault();
		pendingEntry = { section: detail.section, id: detail.id };
		navigate({ page, url: new URL(page.dataset.href!, location.href) }, true);
	}, { signal });
	document.addEventListener('folio:overlay', () => {
		if (hasOverlay()) {
			dragging.cancel();
			gallery.pause();
		} else if (!target) {
			gallery.refresh();
			revealEntry();
		}
	}, { signal });
	window.addEventListener('focus', revealEntry, { signal });
	document.addEventListener('visibilitychange', () => {
		if (document.hidden && target) settle(target);
		else revealEntry();
	}, { signal });
	window.addEventListener('popstate', () => {
		pendingEntry = null;
		const next = destination(location.href);
		if (next) navigate(next, false);
	}, { signal });
	window.addEventListener('pageshow', event => {
		if (!event.persisted) return;
		const next = destination(location.href);
		if (next) { syncLocation(next.page); settle(next); }
	}, { signal });

	syncLocation(current);
	const observer = new ResizeObserver(() => {
		if (!target) dragging.reflow(current);
		revealEntry();
	});
	observer.observe(tray);
	if (import.meta.hot) import.meta.hot.dispose(() => {
		events.abort();
		observer.disconnect();
		cancelMotions();
	});
}

const stage = document.querySelector<HTMLElement>('[data-folio]');
if (stage) mountChapters(stage);

