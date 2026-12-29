import { backdropFor } from '../consts';

export function mountBackdrop(nav: HTMLAnchorElement[], signal: AbortSignal) {
	const root = document.querySelector<HTMLElement>('[data-backdrop]')!;
	const current = () => backdropFor(document.body.dataset.chapter!);

	function prepare(key: ReturnType<typeof backdropFor>) {
		const layer = root.querySelector<HTMLElement>(`[data-layer="${key}"]`)!;
		const template = layer.querySelector('template');
		if (template) {
			const picture = document.createElement('picture');
			picture.append(template.content);
			template.replaceWith(picture);
		}
		return layer.querySelector('img')!;
	}

	for (const link of nav) {
		const warm = () => prepare(backdropFor(link.dataset.folioLink!));
		link.addEventListener('pointerenter', warm, { signal });
		link.addEventListener('focus', warm, { signal });
	}

	// Navigation can finish before a slow photo. Keep the old layer until the new
	// one is decoded, and never let a late completion undo a newer selection.
	async function show() {
		const key = current();
		if (root.dataset.backdrop === key) return;
		const image = prepare(key);
		try { await image.decode(); } catch { /* The layer also has a solid fallback. */ }
		if (!signal.aborted && current() === key) root.dataset.backdrop = key;
	}
	document.addEventListener('folio:chapterchange', show, { signal });
	window.addEventListener('pageshow', show, { signal });

	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const fine = matchMedia('(any-hover: hover) and (any-pointer: fine)');
	let frame = 0, lastTime = 0;
	let x = 0, y = 0, targetX = 0, targetY = 0;
	let photo: HTMLImageElement | undefined;

	function tick(now: number) {
		const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : 1 / 60;
		lastTime = now;
		const blend = 1 - Math.exp(-3.5 * dt);
		x += (targetX - x) * blend;
		y += (targetY - y) * blend;
		// Translate inside the 1.035 scale, opposite the pointer, in viewport percentages.
		photo!.style.transform = `translate3d(${-.336 * x}%, ${-.21 * y}%, 0)`;
		if ((targetX - x) ** 2 + (targetY - y) ** 2 > .000001) frame = requestAnimationFrame(tick);
		else frame = lastTime = 0;
	}
	function pause() {
		cancelAnimationFrame(frame);
		frame = lastTime = 0;
	}
	function reset() {
		pause();
		x = y = targetX = targetY = 0;
		photo?.style.removeProperty('transform');
	}
	function center() {
		targetX = targetY = 0;
		if (!frame && (x || y) && current() === 'home' && !document.hidden) frame = requestAnimationFrame(tick);
	}
	function pointer(event: PointerEvent) {
		if (event.pointerType !== 'mouse') {
			if (frame || x || y) reset();
			return;
		}
		if (current() !== 'home' || reduced.matches || !fine.matches || document.hidden) return;
		photo ??= prepare('home');
		targetX = 2 * event.clientX / window.innerWidth - 1;
		targetY = 2 * event.clientY / window.innerHeight - 1;
		if (!frame) frame = requestAnimationFrame(tick);
	}

	window.addEventListener('pointermove', pointer, { passive: true, signal });
	window.addEventListener('pointerdown', pointer, { passive: true, signal });
	window.addEventListener('blur', center, { signal });
	document.addEventListener('pointerleave', center, { signal });
	document.addEventListener('visibilitychange', pause, { signal });
	document.addEventListener('folio:chapterchange', pause, { signal });
	reduced.addEventListener('change', reset, { signal });
	fine.addEventListener('change', reset, { signal });
	signal.addEventListener('abort', reset, { once: true });
}
