import { createGalleryBend } from './photo-bend';

type Drag = {
	id: number; x: number; y: number; origin: number;
	lastX: number; lastTime: number; speed: number; moved: boolean;
};

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
const modulo = (value: number, count: number) => ((value % count) + count) % count;

export function enableContentFolders(tray: HTMLElement) {
	const root = tray.querySelector<HTMLElement>('[data-content-folder]')!;
	const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-gallery-card]'));
	const count = cards.length;
	if (!count) return;

	const viewport = root.querySelector<HTMLElement>('[data-gallery-viewport]')!;
	const previous = root.querySelector<HTMLButtonElement>('[data-gallery-prev]')!;
	const next = root.querySelector<HTMLButtonElement>('[data-gallery-next]')!;
	const caption = root.querySelector<HTMLElement>('[data-gallery-caption]')!;
	const panel = root.closest<HTMLElement>('[data-page]')!;
	const loops = count >= 3;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const controller = new AbortController();
	const { signal } = controller;
	let visible = new Map<number, number>();
	const bend = createGalleryBend(root.querySelector<SVGFilterElement>('[data-turn-template]')!, cards, () => visible);
	// Lay out the first view at its starting angle before the chapter fades in.
	let phase = count > 1 && !reduced.matches ? .8 : 0;
	let target = 0, velocity = 0;
	let current: HTMLElement | undefined;
	let width = 0, perspective = 0, spacing = 0, dragDistance = 1;
	let frame = 0, lastFrame = 0, snapTimer = 0, ignoreClickUntil = 0;
	let paused = false, firstVisit = true;
	let drag: Drag | null = null;
	let followThrough = false;

	const available = () => !paused && !panel.hidden && !panel.inert && !document.hidden && !tray.hasAttribute('data-transitioning');
	const bound = (value: number) => loops ? value : clamp(value, 0, count - 1);
	const indexAt = (value: number) => loops ? modulo(Math.round(value), count) : Math.round(bound(value));

	function paint() {
		if (!width) return;
		const nearest = cards[indexAt(phase)];
		const shown = new Map<number, number>();
		const radius = Math.ceil(1.26 / spacing);
		for (let slot = Math.floor(phase) - radius; slot <= Math.ceil(phase) + radius; slot++) {
			if (!loops && (slot < 0 || slot >= count)) continue;
			const angle = (slot - phase) * spacing;
			if (Math.abs(angle) >= 1.26) continue;
			const index = modulo(slot, count);
			const card = cards[index];
			shown.set(index, angle);
			card.hidden = false;
			// Compensate for perspective so near prints keep their place along the wall.
			const distance = Math.cos(angle * 1.08);
			const screenX = width * .46 * angle;
			const yaw = -angle - Math.atan(screenX / perspective);
			card.style.setProperty('--gallery-x', (screenX * distance).toFixed(2) + 'px');
			card.style.setProperty('--gallery-z', ((1 - distance) * perspective).toFixed(2) + 'px');
			card.style.setProperty('--gallery-yaw', (yaw * 180 / Math.PI).toFixed(2) + 'deg');
			card.style.zIndex = String(Math.round((1 - distance) * 1000));
			const edge = clamp((1.26 - Math.abs(angle)) / .16, 0, 1);
			card.style.opacity = String(edge * edge * (3 - 2 * edge));
		}
		if (current !== nearest) {
			if (current) {
				current.tabIndex = -1;
				current.removeAttribute('aria-current');
			}
			current = nearest;
			current.tabIndex = 0;
			current.setAttribute('aria-current', 'true');
			caption.textContent = [current.getAttribute('aria-label'), current.dataset.meta].join(' · ');
			// Move keyboard focus before an outgoing print can be hidden.
			const focused = document.activeElement;
			if (focused?.hasAttribute('data-gallery-card') && viewport.contains(focused) && available()) {
				current.focus({ preventScroll: true });
			}
		}
		for (const index of visible.keys()) if (!shown.has(index)) cards[index].hidden = true;
		visible = shown;
		previous.disabled = count < 2 || (!loops && target <= 0);
		next.disabled = count < 2 || (!loops && target >= count - 1);
	}
	function measure() {
		width = viewport.clientWidth;
		if (!width) return;
		const height = viewport.clientHeight;
		const short = window.innerHeight <= 540;
		const compact = width < 520 || short;
		spacing = Math.max(compact ? .63 : .36, loops ? 2.54 / count : 0);
		perspective = Math.max(240, width * .78);
		dragDistance = Math.max(82, width * .46 * spacing);
		viewport.toggleAttribute('data-short', short);
		viewport.style.setProperty('--gallery-perspective', perspective + 'px');
		viewport.style.setProperty('--gallery-height', Math.min(height * (short ? .7 : .45), width * (compact ? .21 : .111)) + 'px');
		paint();
	}
	function tick(now: number) {
		frame = 0;
		if (!available()) return;
		const dt = lastFrame ? Math.min(.08, (now - lastFrame) / 1000) : .016;
		lastFrame = now;
		const displacement = phase - target;
		const rate = 15;
		const slope = velocity + rate * displacement;
		const decay = Math.exp(-rate * dt);
		const previousPhase = phase;
		phase = bound(target + (displacement + slope * dt) * decay);
		velocity = (velocity - rate * slope * dt) * decay;
		if (Math.abs(target - phase) < .001 && Math.abs(velocity) < .015) { phase = target; velocity = 0; }
		if (followThrough) bend.move((previousPhase - phase) * dragDistance / Math.max(8, dt * 1000));
		paint();
		if (phase !== target || velocity) frame = requestAnimationFrame(tick);
		else { lastFrame = 0; followThrough = false; }
	}
	function move(value: number, immediate = false) {
		target = bound(value);
		if (immediate || reduced.matches) {
			cancelAnimationFrame(frame);
			frame = lastFrame = velocity = 0;
			phase = target;
			paint();
		} else if (!frame) frame = requestAnimationFrame(tick);
	}
	function clearDrag() {
		const pointer = drag?.id;
		drag = null;
		delete viewport.dataset.dragging;
		if (pointer !== undefined && viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer);
	}
	function stop() {
		cancelAnimationFrame(frame);
		clearTimeout(snapTimer);
		bend.reset();
		followThrough = false;
		frame = lastFrame = velocity = 0;
		target = phase;
		clearDrag();
	}
	function step(amount: number) {
		if (!available() || count < 2) return;
		clearTimeout(snapTimer);
		move(Math.round(target) + amount);
	}
	function aim(index: number) {
		return loops ? index + Math.round((phase - index) / count) * count : index;
	}
	function refresh() {
		paused = false;
		measure();
		if (!available()) return;
		move(firstVisit ? 0 : Math.round(phase));
		firstVisit = false;
	}

	cards.forEach(card => { card.hidden = true; card.tabIndex = -1; });
	root.dataset.ready = '';
	previous.addEventListener('click', () => step(-1), { signal });
	next.addEventListener('click', () => step(1), { signal });
	viewport.addEventListener('wheel', event => {
		if (!available() || count < 2 || event.ctrlKey || event.metaKey) return;
		const amount = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
		if (!amount) return;
		const pixels = amount * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? width : 1);
		const delta = clamp(pixels / dragDistance, -1.25, 1.25);
		if (!loops && bound(target + delta) === target) return;
		event.preventDefault();
		clearTimeout(snapTimer);
		followThrough = true;
		if (event.deltaMode || (Math.abs(amount) >= 80 && Number.isInteger(amount))) step(Math.sign(amount));
		else {
			move(target + delta);
			snapTimer = window.setTimeout(() => move(Math.round(target)), 140);
		}
	}, { passive: false, signal });
	viewport.addEventListener('pointerdown', event => {
		if (!available() || count < 2 || !event.isPrimary || event.button !== 0) return;
		stop();
		ignoreClickUntil = 0;
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: phase,
			lastX: event.clientX, lastTime: event.timeStamp, speed: 0, moved: false };
	}, { signal });
	window.addEventListener('pointermove', event => {
		if (!drag || drag.id !== event.pointerId) return;
		const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
		if (!drag.moved) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
			if (Math.abs(dy) > Math.abs(dx)) { drag = null; move(Math.round(phase)); return; }
			drag.moved = true;
			viewport.setPointerCapture(event.pointerId);
			viewport.dataset.dragging = '';
		}
		const elapsed = Math.max(8, event.timeStamp - drag.lastTime);
		drag.speed = .45 * drag.speed + .55 * (drag.lastX - event.clientX) / (dragDistance * elapsed);
		drag.lastTime = event.timeStamp;
		drag.lastX = event.clientX;
		const previousPhase = phase;
		move(drag.origin - dx / dragDistance, true);
		bend.move((previousPhase - phase) * dragDistance / elapsed);
	}, { signal });
	function release(event: PointerEvent) {
		if (!drag || drag.id !== event.pointerId) return;
		const gesture = drag;
		bend.release();
		clearDrag();
		followThrough = gesture.moved;
		if (gesture.moved) ignoreClickUntil = performance.now() + 300;
		const speed = event.type === 'pointerup' && event.timeStamp - gesture.lastTime < 100 && !reduced.matches ? gesture.speed : 0;
		velocity = clamp(speed * 1000, -14, 14);
		move(Math.round(phase + clamp(speed * 150, -2.5, 2.5)));
	}
	window.addEventListener('pointerup', release, { signal });
	viewport.addEventListener('pointercancel', release, { signal });
	viewport.addEventListener('lostpointercapture', event => {
		if (event.target === viewport) release(event);
	}, { signal });
	viewport.addEventListener('dragstart', event => event.preventDefault(), { signal });
	viewport.addEventListener('click', event => {
		if (event.detail && performance.now() < ignoreClickUntil) {
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		if (!available() || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
		const card = event.target instanceof Element && event.target.closest<HTMLElement>('[data-gallery-card]');
		if (card) move(aim(cards.indexOf(card)), true);
	}, { capture: true, signal });
	viewport.addEventListener('keydown', event => {
		if (!available() || event.altKey || event.metaKey || event.ctrlKey || count < 2) return;
		if (event.key === 'Enter' && event.target === viewport && current) {
			event.preventDefault(); current.click(); return;
		}
		if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
		event.preventDefault();
		viewport.focus({ preventScroll: true });
		if (event.key === 'Home' || event.key === 'End') move(aim(event.key === 'Home' ? 0 : count - 1));
		else step(event.key === 'ArrowLeft' ? -1 : 1);
	}, { signal });

	const observer = new ResizeObserver(measure);
	observer.observe(viewport);
	window.addEventListener('blur', stop, { signal });
	window.addEventListener('focus', () => { if (available()) refresh(); }, { signal });
	window.addEventListener('pagehide', stop, { signal });
	document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (available()) refresh(); }, { signal });
	if (import.meta.hot) import.meta.hot.dispose(() => { stop(); observer.disconnect(); controller.abort(); });
	refresh();
	return {
		panel,
		pause() { paused = true; stop(); },
		refresh,
		indexOf(id: string) { return cards.findIndex(card => card.dataset.openPhoto === id); },
		select(index: number) {
			if (!available() || !cards[index]) return false;
			stop(); move(aim(index), true);
			cards[index].focus({ preventScroll: true });
			viewport.scrollIntoView({ block: 'nearest' });
			return true;
		},
	};
}
