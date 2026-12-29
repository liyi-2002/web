import type { mountPhotographicLandscape } from '../scene/photographic-landscape';

function watchBackdrop(canvas: HTMLCanvasElement) {
	const events = new AbortController();
	const { signal } = events;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const fine = matchMedia('(any-hover: hover) and (any-pointer: fine)');
	const coarse = matchMedia('(any-pointer: coarse)');
	let mouseActive = !coarse.matches;
	let scene: ReturnType<typeof mountPhotographicLandscape>;
	let loading = false;
	let pendingMove: { x: number; y: number } | undefined;

	function enabled() {
		return !signal.aborted && !reduced.matches && fine.matches && mouseActive;
	}
	function onHome() {
		return document.body.dataset.chapter === 'home';
	}
	async function sync() {
		const active = enabled();
		if (!active) {
			scene?.dispose();
			scene = undefined;
		}
		// An existing scene pauses on chapter changes and can reuse its texture on return.
		if (scene) return;
		if (!active || !onHome()) {
			pendingMove = undefined;
			canvas.dataset.scene = 'static';
			return;
		}
		canvas.dataset.scene = 'loading';
		if (loading) return;
		loading = true;
		try {
			const { mountPhotographicLandscape } = await import('../scene/photographic-landscape');
			if (!enabled() || !onHome()) return;
			scene = mountPhotographicLandscape(canvas);
			if (pendingMove) scene?.move(pendingMove.x, pendingMove.y);
		} catch {
			if (enabled() && onHome()) canvas.dataset.scene = 'fallback';
		} finally {
			loading = false;
			pendingMove = undefined;
		}
	}
	function inputChanged() {
		// A touchscreen with a secondary mouse starts on the poster until the mouse is used.
		mouseActive = !coarse.matches;
		sync();
	}
	function pointer(event: PointerEvent) {
		const mouse = event.pointerType === 'mouse';
		if (mouseActive !== mouse) {
			mouseActive = mouse;
			sync();
		}
		if (!mouse || !onHome()) return;
		if (scene) scene.move(event.clientX, event.clientY);
		else if (loading && enabled()) pendingMove = { x: event.clientX, y: event.clientY };
	}

	reduced.addEventListener('change', sync, { signal });
	fine.addEventListener('change', inputChanged, { signal });
	coarse.addEventListener('change', inputChanged, { signal });
	window.addEventListener('pointerdown', pointer, { signal, passive: true });
	window.addEventListener('pointermove', pointer, { signal, passive: true });
	window.addEventListener('pageshow', event => {
		if (event.persisted) sync();
	}, { signal });
	document.addEventListener('folio:chapterchange', sync, { signal });
	sync();
	if (import.meta.hot) import.meta.hot.dispose(() => {
		events.abort();
		scene?.dispose();
	});
}

const canvas = document.querySelector<HTMLCanvasElement>('.backdrop-canvas');
if (canvas) watchBackdrop(canvas);
