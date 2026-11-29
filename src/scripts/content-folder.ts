type Drag = {
	id: number; x: number; y: number; left: number;
	lastX: number; lastTime: number; velocity: number; horizontal: boolean; snap: string;
};
type CardGeometry = { center: number; width: number };
type Row = {
	root: HTMLElement; viewport: HTMLElement; cards: HTMLElement[]; geometry: CardGeometry[];
	width: number; scrollWidth: number; current: number; initialized: boolean;
	drag: Drag | null; suppressClickUntil: number; pointer: number | null; focus: number[];
	painted: Set<number>; marked: number; position: HTMLInputElement | null; scrubbing: boolean; scrubIndex: number;
	focusTarget: number | 'center' | null; wheelTimer: number;
	hoverIndex: number; hoverTimer: number; hoverX: number | null; hoverY: number;
};
type Folder = { root: HTMLElement; panel: HTMLElement; rows: Row[]; cards: HTMLElement[] };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const isEditable = (target: EventTarget | null) => target instanceof Element
	&& Boolean(target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));

/** Hover brings the intended card to the center; real content keeps its native link. */
export function enableContentFolders(tray: HTMLElement): { pause(): void; refresh(): void; select(section: string, id: string): boolean } {
	const folders: Folder[] = [];
	for (const root of tray.querySelectorAll<HTMLElement>('[data-content-folder]')) {
		const panel = root.closest<HTMLElement>('[data-page]');
		if (!panel) continue;
		const rows: Row[] = [];
		for (const shelf of root.querySelectorAll<HTMLElement>('[data-folder-row]')) {
			const viewport = shelf.querySelector<HTMLElement>('[data-folder-viewport]');
			if (!viewport) continue;
			const cards = Array.from(viewport.querySelectorAll<HTMLElement>('[data-folder-card]'));
			rows.push({ root: shelf, viewport, cards, geometry: [], width: 0, scrollWidth: 0,
				current: Math.min(rows.length % 2 ? 4 : 3, Math.max(0, cards.length - 1)), initialized: false,
				drag: null, suppressClickUntil: 0, pointer: null, focus: cards.map(() => 0),
				painted: new Set(), marked: -1, position: shelf.querySelector<HTMLInputElement>('[data-folder-position]'),
				scrubbing: false, scrubIndex: 0, focusTarget: null, wheelTimer: 0,
				hoverIndex: -1, hoverTimer: 0, hoverX: null, hoverY: 0 });
		}
		if (rows.length) folders.push({ root, panel, rows, cards: rows.flatMap(row => row.cards) });
	}
	const controller = new AbortController();
	const { signal } = controller;
	const dirty = new Set<Row>();
	let frame = 0, previousFrame = 0;
	let paused = false, blurred = false, disposed = false;
	function active(folder: Folder) {
		return !disposed && !paused && !blurred && !document.hidden && !folder.panel.hidden
			&& !folder.panel.inert && !folder.root.closest('[inert]') && !tray.hasAttribute('data-transitioning');
	}
	function limit(row: Row) { return Math.max(0, row.scrollWidth - row.width); }
	function centerOffset(row: Row, index: number) {
		return clamp((row.geometry[index]?.center ?? row.width / 2) - row.width / 2, 0, limit(row));
	}
	function lowerBound(row: Row, position: number) {
		let low = 0, high = row.geometry.length;
		while (low < high) {
			const middle = (low + high) >>> 1;
			if (row.geometry[middle].center < position) low = middle + 1;
			else high = middle;
		}
		return low;
	}
	function nearest(row: Row, left = row.viewport.scrollLeft) {
		if (!row.geometry.length) return 0;
		const point = left + row.width / 2;
		const next = Math.min(lowerBound(row, point), row.geometry.length - 1);
		return next > 0 && Math.abs(row.geometry[next - 1].center - point) <= Math.abs(row.geometry[next].center - point) ? next - 1 : next;
	}
	function syncPosition(row: Row) {
		if (row.marked !== row.current) {
			row.cards[row.marked]?.removeAttribute('data-current');
			row.cards[row.current]?.setAttribute('data-current', '');
			row.marked = row.current;
		}
		if (!row.position) return;
		if (!row.scrubbing && Number(row.position.value) !== row.current) row.position.value = String(row.current);
		const title = row.cards[row.current]?.querySelector('h4')?.textContent?.trim() || '空白卡片';
		const description = `${title}，第 ${row.current + 1} 张，共 ${row.cards.length} 张`;
		if (row.position.getAttribute('aria-valuetext') !== description) row.position.setAttribute('aria-valuetext', description);
	}
	function resetCard(row: Row, index: number) {
		row.focus[index] = 0;
		const style = row.cards[index].style;
		style.setProperty('--card-focus', '0');
		style.setProperty('--card-lift', '0px');
		style.setProperty('--card-depth', '10');
		style.setProperty('--card-spread', '0px');
	}
	function paint(row: Row, blend: number) {
		if (!row.width || !row.geometry.length) return false;
		// Resize may dispatch a native scroll before ResizeObserver updates the cached layout.
		// Keep the current card anchored until measure() can recenter it in the new geometry.
		const first = row.cards[0];
		if (row.viewport.clientWidth !== row.width || first.offsetWidth !== row.geometry[0].width
			|| first.offsetLeft + first.offsetWidth / 2 !== row.geometry[0].center) return false;
		const left = clamp(row.viewport.scrollLeft, 0, limit(row));
		const focalPoint = typeof row.focusTarget === 'number'
			? (row.geometry[row.focusTarget]?.center ?? left + row.width / 2) - left
			: row.pointer !== null && !row.drag?.horizontal ? row.pointer : row.width / 2;
		row.current = nearest(row, left);
		syncPosition(row);
		// Keep every item accessible, but only animate the visible ribbon and its nearby buffer.
		const buffer = Math.max(64, row.geometry[0].width * 1.6);
		const start = lowerBound(row, left - buffer);
		const end = lowerBound(row, left + row.width + buffer);
		for (const index of row.painted) if (index < start || index >= end) resetCard(row, index);
		const painted = new Set<number>();
		let unsettled = false;
		for (let index = start; index < end; index++) {
			const card = row.cards[index];
			painted.add(index);
			const geometry = row.geometry[index];
			const distance = geometry.center - left - focalPoint;
			const radius = Math.max(48, geometry.width * 1.18);
			const target = row.focusTarget === null ? 0 : Math.exp(-Math.pow(distance / radius, 2) * 1.4);
			const delta = target - row.focus[index];
			const focus = Math.abs(delta) < .002 ? target : row.focus[index] + delta * blend;
			row.focus[index] = focus;
			unsettled ||= Math.abs(target - focus) >= .002;
			card.style.setProperty('--card-focus', focus.toFixed(4));
			card.style.setProperty('--card-lift', `${(-2 * focus).toFixed(2)}px`);
			card.style.setProperty('--card-depth', String(10 + Math.round(focus * 100)));
			const spread = Math.sign(distance) * 5 * Math.exp(-Math.pow(Math.abs(distance) / radius - .9, 2) * 2) * (1 - focus);
			card.style.setProperty('--card-spread', `${spread.toFixed(2)}px`);
		}
		row.painted = painted;
		return unsettled;
	}
	function render(now: number) {
		frame = 0;
		if (disposed) return;
		const dt = previousFrame ? Math.min(40, now - previousFrame) : 16;
		previousFrame = now;
		const blend = 1 - Math.exp(-dt / 48);
		for (const row of dirty) if (!paint(row, blend)) dirty.delete(row);
		if (dirty.size) frame = requestAnimationFrame(render);
		else previousFrame = 0;
	}
	function requestPaint(row: Row) {
		if (disposed) return;
		dirty.add(row);
		if (!frame) frame = requestAnimationFrame(render);
	}
	function scroll(row: Row, left: number, smooth = true) {
		row.pointer = null;
		row.viewport.scrollTo({ left: clamp(left, 0, limit(row)), behavior: smooth ? 'smooth' : 'instant' });
		requestPaint(row);
	}
	function center(row: Row, index: number, smooth = true, emphasize = true) {
		const next = clamp(index, 0, Math.max(0, row.cards.length - 1));
		cancelHover(row);
		stopWheel(row);
		if (emphasize) row.focusTarget = next;
		scroll(row, centerOffset(row, next), smooth);
	}
	function cancelHover(row: Row, forgetPointer = false) {
		window.clearTimeout(row.hoverTimer);
		row.hoverTimer = 0;
		row.hoverIndex = -1;
		if (forgetPointer) row.hoverX = null;
	}
	function stopWheel(row: Row) {
		window.clearTimeout(row.wheelTimer);
		row.wheelTimer = 0;
		delete row.viewport.dataset.wheeling;
	}
	function release(row: Row) {
		const drag = row.drag;
		row.drag = null;
		delete row.root.dataset.folderDragging;
		delete row.viewport.dataset.dragging;
		if (!drag) return null;
		if (drag.snap) row.viewport.style.scrollSnapType = drag.snap;
		else row.viewport.style.removeProperty('scroll-snap-type');
		if (row.viewport.hasPointerCapture(drag.id)) row.viewport.releasePointerCapture(drag.id);
		return drag;
	}
	function haltRow(row: Row) {
		const left = row.viewport.scrollLeft;
		cancelHover(row, true);
		stopWheel(row);
		const drag = release(row);
		row.scrubbing = false;
		delete row.root.dataset.scrubbing;
		if (drag?.horizontal) row.suppressClickUntil = performance.now() + 350;
		scroll(row, left, false);
	}
	function finishScrub(row: Row) {
		if (!row.scrubbing) return;
		row.scrubbing = false;
		delete row.root.dataset.scrubbing;
		center(row, row.scrubIndex);
	}
	function halt(folder: Folder) { folder.rows.forEach(haltRow); }
	function measure(folder: Folder) {
		for (const row of folder.rows) {
			const width = row.viewport.clientWidth;
			if (width <= 0 || !row.cards.length) continue;
			const geometry = row.cards.map(card => ({ center: card.offsetLeft + card.offsetWidth / 2, width: card.offsetWidth }));
			const scrollWidth = row.viewport.scrollWidth;
			const changed = width !== row.width || scrollWidth !== row.scrollWidth
				|| geometry.some((card, i) => card.center !== row.geometry[i]?.center || card.width !== row.geometry[i]?.width);
			if (changed || !row.initialized) {
				const current = typeof row.focusTarget === 'number' ? row.focusTarget : row.current;
				cancelHover(row, true);
				stopWheel(row);
				release(row);
				row.width = width; row.scrollWidth = scrollWidth; row.geometry = geometry;
				row.initialized = true;
				center(row, current, false, false);
			}
			requestPaint(row);
		}
	}
	function setPointer(row: Row, event: PointerEvent) {
		const rect = row.viewport.getBoundingClientRect();
		row.pointer = clamp((event.clientX - rect.left) * row.width / Math.max(1, rect.width), 0, row.width);
		row.focusTarget = 'center';
		requestPaint(row);
	}
	function followCard(folder: Folder, row: Row, event: PointerEvent) {
		if (event.pointerType === 'touch' || event.buttons || row.scrubbing || row.wheelTimer
			|| performance.now() < row.suppressClickUntil) return;
		// A card moving under a stationary pointer must not select the next card in turn.
		if (row.hoverX !== null && Math.hypot(event.clientX - row.hoverX, event.clientY - row.hoverY) < 3) return;
		row.hoverX = event.clientX; row.hoverY = event.clientY;
		const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-folder-card]') : null;
		const index = card ? row.cards.indexOf(card) : -1;
		if (index === row.hoverIndex) return;
		cancelHover(row);
		row.hoverIndex = index;
		if (index < 0 || index === row.focusTarget) return;
		// Brief intent filtering keeps a quick sweep across several cards from jittering.
		row.hoverTimer = window.setTimeout(() => {
			row.hoverTimer = 0;
			if (!active(folder) || row.drag || row.scrubbing || row.wheelTimer) return;
			folder.cards.forEach(item => delete item.dataset.selected);
			center(row, index);
		}, 65);
	}
	for (const folder of folders) {
		folder.root.dataset.folderReady = '';
		for (const row of folder.rows) {
			if (row.position) {
				const position = row.position;
				position.min = '0';
				position.max = String(Math.max(0, row.cards.length - 1));
				position.step = '1';
				position.disabled = row.cards.length < 2;
				position.addEventListener('pointerdown', event => {
					if (!active(folder)) { event.preventDefault(); return; }
					haltRow(row);
					row.scrubbing = true;
					row.scrubIndex = Number(position.value);
					row.root.dataset.scrubbing = '';
				}, { signal });
				position.addEventListener('input', () => {
					if (!active(folder)) return;
					row.scrubIndex = clamp(Number(position.value) || 0, 0, row.cards.length - 1);
					center(row, row.scrubIndex, false);
				}, { signal });
				position.addEventListener('change', () => finishScrub(row), { signal });
				position.addEventListener('pointerup', () => finishScrub(row), { signal });
				position.addEventListener('lostpointercapture', () => finishScrub(row), { signal });
				position.addEventListener('pointercancel', () => { haltRow(row); requestPaint(row); }, { signal });
				position.addEventListener('blur', () => finishScrub(row), { signal });
			}
			row.viewport.addEventListener('scroll', () => { row.pointer = null; requestPaint(row); }, { signal, passive: true });
			row.viewport.addEventListener('pointerleave', () => { row.pointer = null; cancelHover(row, true); requestPaint(row); }, { signal });
			row.viewport.addEventListener('pointerdown', event => {
				if (!active(folder) || !event.isPrimary || event.button !== 0) return;
				folder.cards.forEach(card => delete card.dataset.selected);
				setPointer(row, event);
				haltRow(row);
				row.hoverX = event.clientX; row.hoverY = event.clientY;
				if (event.pointerType === 'touch') { setPointer(row, event); return; }
				row.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: row.viewport.scrollLeft,
					lastX: event.clientX, lastTime: performance.now(), velocity: 0, horizontal: false,
					snap: row.viewport.style.scrollSnapType };
			}, { signal, passive: true });
			row.viewport.addEventListener('pointermove', event => {
				if (!active(folder)) return;
				const drag = row.drag;
				if (!drag) {
					followCard(folder, row, event);
					return;
				}
				if (drag.id !== event.pointerId) return;
				const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
				if (!drag.horizontal) {
					if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { release(row); return; }
					if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) { setPointer(row, event); return; }
					drag.horizontal = true;
					row.focusTarget = 'center';
					row.root.dataset.folderDragging = '';
					row.viewport.dataset.dragging = '';
					row.viewport.style.scrollSnapType = 'none';
					row.viewport.setPointerCapture(event.pointerId);
				}
				if (event.cancelable) event.preventDefault();
				const now = performance.now(), elapsed = Math.max(1, now - drag.lastTime);
				const sample = clamp((event.clientX - drag.lastX) / elapsed, -3, 3);
				// A short moving average avoids a single noisy mouse event launching the whole ribbon.
				drag.velocity += (sample - drag.velocity) * (1 - Math.exp(-elapsed / 35));
				drag.lastX = event.clientX; drag.lastTime = now;
				scroll(row, drag.left - dx, false);
			}, { signal, passive: false });
			row.viewport.addEventListener('pointerup', event => {
				row.hoverX = event.clientX; row.hoverY = event.clientY;
				if (event.pointerType === 'touch') { row.pointer = null; requestPaint(row); return; }
				if (row.drag?.id !== event.pointerId) return;
				const drag = row.drag, left = row.viewport.scrollLeft;
				release(row);
				if (!drag.horizontal) return;
				row.suppressClickUntil = performance.now() + 350;
				const age = performance.now() - drag.lastTime;
				const velocity = age < 120 ? drag.velocity * Math.exp(-age / 80) : 0;
				const travel = Math.min(row.width * .45, Math.max(40, Math.abs(event.clientX - drag.x) * .75));
				const glide = clamp(velocity * 125, -travel, travel);
				center(row, nearest(row, clamp(left - glide, 0, limit(row))));
			}, { signal });
			row.viewport.addEventListener('pointercancel', event => {
				row.pointer = null;
				cancelHover(row, true);
				stopWheel(row);
				if (row.drag?.id === event.pointerId) haltRow(row); else requestPaint(row);
			}, { signal });
			row.viewport.addEventListener('lostpointercapture', () => { if (row.drag) haltRow(row); }, { signal });
			row.viewport.addEventListener('dragstart', event => event.preventDefault(), { signal });
			row.viewport.addEventListener('wheel', event => {
				if (!active(folder) || event.ctrlKey || row.drag || row.scrubbing) return;
				const axis = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
				const delta = axis * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? row.width : 1);
				const next = clamp(row.viewport.scrollLeft + delta, 0, limit(row));
				if (!delta || next === row.viewport.scrollLeft) return;
				event.preventDefault();
				cancelHover(row);
				row.focusTarget = 'center';
				window.clearTimeout(row.wheelTimer);
				row.viewport.dataset.wheeling = '';
				scroll(row, next, false);
				// Keep native snap from undoing small trackpad deltas before the gesture ends.
				row.wheelTimer = window.setTimeout(() => {
					const index = nearest(row);
					stopWheel(row);
					if (active(folder)) center(row, index);
				}, 180);
			}, { signal, passive: false });
			row.viewport.addEventListener('click', event => {
				if (performance.now() < row.suppressClickUntil && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); return; }
				if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
				const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-folder-card]') : null;
				if (!card || !row.cards.includes(card) || !active(folder)) return;
				// Actual articles and photographs use their own links; empty cards only center and magnify.
				if (card instanceof HTMLAnchorElement) return;
				event.preventDefault();
				center(row, row.cards.indexOf(card));
			}, { signal, capture: true });
			row.viewport.addEventListener('focusin', event => {
				const card = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-folder-card]') : null;
				if (card && row.cards.includes(card) && card.matches(':focus-visible') && active(folder)) center(row, row.cards.indexOf(card));
			}, { signal });
		}
		folder.root.addEventListener('keydown', event => {
			if (!active(folder) || isEditable(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
			if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
			const target = event.target instanceof Element ? event.target : null;
			const row = folder.rows.find(item => target && item.viewport.contains(target)) || folder.rows[0];
			if (!row?.cards.length) return;
			event.preventDefault();
			const current = target?.closest<HTMLElement>('[data-folder-card]');
			const index = event.key === 'Home' ? 0 : event.key === 'End' ? row.cards.length - 1
				: clamp((current ? row.cards.indexOf(current) : nearest(row)) + (event.key === 'ArrowLeft' ? -1 : 1), 0, row.cards.length - 1);
			row.cards[index].focus({ preventScroll: true });
			center(row, index);
		}, { signal });
	}
	const observer = new ResizeObserver(() => folders.forEach(measure));
	folders.forEach(folder => {
		folder.rows.forEach(row => { observer.observe(row.viewport); if (row.cards[0]) observer.observe(row.cards[0]); });
		measure(folder);
	});
	window.addEventListener('pointerup', () => folders.forEach(folder => folder.rows.forEach(row => {
		if (row.drag) haltRow(row);
		finishScrub(row);
	})), { signal });
	window.addEventListener('blur', () => { blurred = true; folders.forEach(halt); }, { signal });
	window.addEventListener('focus', () => { blurred = false; folders.forEach(measure); }, { signal });
	window.addEventListener('pagehide', () => folders.forEach(halt), { signal });
	document.addEventListener('visibilitychange', () => { if (document.hidden) folders.forEach(halt); else folders.forEach(measure); }, { signal });
	function dispose() {
		if (disposed) return;
		disposed = true;
		folders.forEach(halt);
		observer.disconnect(); controller.abort();
		cancelAnimationFrame(frame); frame = 0; dirty.clear();
	}
	document.addEventListener('astro:before-swap', dispose, { signal, once: true });
	if (import.meta.hot) import.meta.hot.dispose(dispose);
	return {
		pause() { paused = true; folders.forEach(halt); },
		refresh() { paused = false; folders.forEach(measure); },
		select(section, id) {
			const folder = folders.find(item => item.panel.dataset.page === section);
			if (!folder || !active(folder)) return false;
			const card = folder.cards.find(item => item.dataset.entryId === id);
			const row = folder.rows.find(item => card && item.cards.includes(card));
			if (!card || !row) return false;
			haltRow(row);
			folder.cards.forEach(item => item.toggleAttribute('data-selected', item === card));
			card.focus({ preventScroll: true });
			center(row, row.cards.indexOf(card));
			return true;
		},
	};
}
