export type Photo = {
	id: string;
	title: string;
	src: string;
	alt: string;
	description?: string;
	date?: string;
	camera?: string;
	location?: string;
};

type Swipe = { id: number; x: number; y: number; origin: number; started: number; horizontal: boolean };
type Slide = { index: number; offset: number; image: HTMLImageElement; state: 'loading' | 'ready' | 'failed' };
type SavedStyle = { element: HTMLElement; property: string; value: string; priority: string };

function readPhotos(value: unknown): Photo[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	return value.filter((photo): photo is Photo => {
		if (!photo || typeof photo !== 'object'
			|| !['id', 'title', 'src', 'alt'].every(key => typeof photo[key] === 'string')
			|| !photo.id.trim() || !photo.title.trim() || !photo.src.trim() || seen.has(photo.id)) return false;
		if (['description', 'date', 'camera', 'location'].some(key => photo[key] !== undefined && typeof photo[key] !== 'string')) return false;
		try {
			if (!['http:', 'https:'].includes(new URL(photo.src, document.baseURI).protocol)) return false;
		} catch { return false; }
		seen.add(photo.id);
		return true;
	});
}

class PhotoViewer extends HTMLElement {
	private cleanup?: () => void;

	connectedCallback() {
		if (this.cleanup) return;
		const dialog = this.querySelector<HTMLDialogElement>('dialog');
		const media = this.querySelector<HTMLElement>('[data-photo-media]');
		const imageHost = this.querySelector<HTMLElement>('[data-photo-image]');
		const state = this.querySelector<HTMLElement>('[data-photo-state]');
		const status = this.querySelector<HTMLElement>('[data-photo-status]');
		const title = this.querySelector<HTMLElement>('[data-photo-title]');
		const description = this.querySelector<HTMLElement>('[data-photo-description]');
		const metadata = this.querySelector<HTMLElement>('[data-photo-metadata]');
		const counter = this.querySelector<HTMLElement>('[data-photo-counter]');
		const previous = this.querySelector<HTMLButtonElement>('[data-photo-prev]');
		const next = this.querySelector<HTMLButtonElement>('[data-photo-next]');
		const close = this.querySelector<HTMLButtonElement>('[data-photo-close]');
		const retry = this.querySelector<HTMLButtonElement>('[data-photo-retry]');
		if (!dialog || !media || !imageHost || !state || !status || !title || !description || !metadata || !counter || !previous || !next || !close || !retry) return;
		let photos: Photo[];
		try { photos = readPhotos(JSON.parse(this.querySelector('[data-photo-library]')?.textContent || '[]')); }
		catch { photos = []; }
		const controller = new AbortController();
		const { signal } = controller;
		const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
		let index = 0;
		let slides: Slide[] = [];
		let motion: Animation | undefined;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		let returnFocus: HTMLElement | null = null;
		let announcedOpen = false;
		let swipe: Swipe | null = null;
		const touches = new Set<number>();
		let savedStyles: SavedStyle[] = [];
		media.toggleAttribute('data-multiple', photos.length > 1);

		function announceOverlay(open: boolean) {
			if (announcedOpen === open) return;
			announcedOpen = open;
			document.dispatchEvent(new CustomEvent('folio:overlay', { detail: { open } }));
		}
		function saveStyle(element: HTMLElement, property: string) {
			savedStyles.push({ element, property, value: element.style.getPropertyValue(property), priority: element.style.getPropertyPriority(property) });
		}
		function lockScroll() {
			const scrollbar = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
			for (const element of [document.documentElement, document.body]) {
				saveStyle(element, 'overflow');
				element.style.overflow = 'hidden';
			}
			if (scrollbar > 0) {
				saveStyle(document.body, 'padding-right');
				document.body.style.paddingRight = `${parseFloat(getComputedStyle(document.body).paddingRight) + scrollbar}px`;
			}
		}
		function readOffset() {
			const transform = getComputedStyle(imageHost!).transform;
			return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
		}
		function settle(from: number) {
			motion?.cancel();
			imageHost!.style.transform = '';
			if (Math.abs(from) < .5 || reduced.matches) return;
			motion = imageHost!.animate([
				{ transform: `translate3d(${from}px,0,0)` }, { transform: 'translate3d(0,0,0)' },
			], { duration: 260 + 130 * Math.min(1, Math.abs(from) / Math.max(1, media!.clientWidth)), easing: 'cubic-bezier(.22,.72,.19,1)' });
		}
		function clearSwipe() {
			const old = swipe;
			swipe = null;
			delete media!.dataset.dragging;
			if (old && media!.hasPointerCapture(old.id)) media!.releasePointerCapture(old.id);
		}
		function cancelSwipe() {
			if (!swipe) return;
			const offset = readOffset();
			clearSwipe();
			settle(offset);
		}
		function finishClose() {
			motion?.cancel();
			imageHost!.style.transform = '';
			clearSwipe();
			touches.clear();
			for (const { image } of slides) image.onload = image.onerror = null;
			slides = [];
			imageHost!.replaceChildren();
			media!.setAttribute('aria-busy', 'false');
			for (const saved of savedStyles.reverse()) {
				if (saved.value) saved.element.style.setProperty(saved.property, saved.value, saved.priority);
				else saved.element.style.removeProperty(saved.property);
			}
			savedStyles = [];
			announceOverlay(false);
			if (returnFocus?.isConnected && !returnFocus.closest('[inert]') && !document.querySelector('dialog[open]')) returnFocus.focus({ preventScroll: true });
			returnFocus = null;
		}
		function updateLoadState() {
			const selected = slides.find(slide => slide.offset === 0);
			if (!dialog!.open || !selected) return;
			const loading = selected.state === 'loading';
			const failed = selected.state === 'failed';
			status!.textContent = loading ? '正在加载照片…' : failed ? '照片暂时无法加载，请重试或浏览其他照片。' : '';
			retry!.hidden = !failed;
			state!.hidden = !loading && !failed;
			media!.setAttribute('aria-busy', String(loading));
		}
		function makeSlide(photoIndex: number, offset: number): Slide {
			const photo = photos[photoIndex];
			const image = new Image();
			const slide: Slide = { index: photoIndex, offset, image, state: 'loading' };
			image.decoding = 'async';
			image.draggable = false;
			image.fetchPriority = offset === 0 ? 'high' : 'low';
			image.alt = photo.alt;
			image.onload = async () => {
				try { await image.decode(); } catch { /* The browser can display a loaded image. */ }
				slide.state = 'ready';
				if (slide.offset === 0 && slides.includes(slide)) updateLoadState();
			};
			image.onerror = () => {
				slide.state = 'failed';
				if (slide.offset === 0 && slides.includes(slide)) updateLoadState();
			};
			image.src = photo.src;
			return slide;
		}
		function renderPhoto(direction = 0) {
			const photo = photos[index];
			if (!photo || !dialog!.open) return;
			title!.textContent = photo.title;
			description!.textContent = photo.description || '';
			description!.hidden = !photo.description?.trim();
			counter!.textContent = `${index + 1} / ${photos.length}`;
			previous!.disabled = next!.disabled = photos.length < 2;
			metadata!.replaceChildren();
			const details: { label: string; value: string }[] = [];
			if (photo.date) {
				const date = new Date(photo.date);
				if (Number.isFinite(date.getTime())) details.push({ label: '拍摄日期', value: dateFormat.format(date) });
			}
			if (photo.location?.trim()) details.push({ label: '地点', value: photo.location });
			if (photo.camera?.trim()) details.push({ label: '相机', value: photo.camera });
			for (const detail of details) {
				const item = document.createElement('li');
				item.textContent = detail.value;
				item.setAttribute('aria-label', `${detail.label}：${detail.value}`);
				metadata!.append(item);
			}
			metadata!.hidden = details.length === 0;
			if (document.activeElement === retry) close!.focus({ preventScroll: true });
			// Reuse the two neighbours so an incoming image follows the finger immediately.
			const old = [...slides];
			slides = (photos.length > 1 ? [0, -1, 1] : [0]).map(offset => {
				const photoIndex = (index + offset + photos.length) % photos.length;
				const slot = old.findIndex(item => item.index === photoIndex && item.offset === offset + direction);
				const fallback = slot >= 0 ? slot : old.findIndex(item => item.index === photoIndex);
				const slide = fallback >= 0 ? old.splice(fallback, 1)[0] : makeSlide(photoIndex, offset);
				slide.offset = offset;
				slide.image.style.transform = `translateX(${offset * 100}%)`;
				slide.image.setAttribute('aria-hidden', String(offset !== 0));
				return slide;
			});
			for (const { image } of old) image.onload = image.onerror = null;
			imageHost!.replaceChildren(...slides.map(slide => slide.image));
			updateLoadState();
		}
		function step(direction: number) {
			if (!dialog!.open || photos.length < 2) return;
			const width = media!.clientWidth;
			const from = Math.max(-width, Math.min(width, readOffset() + direction * width));
			clearSwipe();
			index = (index + direction + photos.length) % photos.length;
			renderPhoto(direction);
			settle(from);
		}
		function openPhoto(id: unknown) {
			if (typeof id !== 'string') return false;
			const target = photos.findIndex(photo => photo.id === id);
			if (target < 0 || document.querySelector('dialog[open]') && !dialog!.open) return false;
			index = target;
			if (!dialog!.open) {
				// A native close event may still be queued from the previous photo.
				if (announcedOpen) finishClose();
				returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
				dialog!.showModal();
				lockScroll();
				announceOverlay(true);
				close!.focus({ preventScroll: true });
			}
			clearSwipe();
			settle(0);
			renderPhoto();
			return true;
		}

		document.addEventListener('folio:open-photo', event => {
			if (event instanceof CustomEvent && openPhoto(event.detail?.id)) event.preventDefault();
		}, { signal });
		previous.addEventListener('click', () => step(-1), { signal });
		next.addEventListener('click', () => step(1), { signal });
		retry.addEventListener('click', () => {
			const slide = slides.find(item => item.offset === 0);
			if (slide?.state !== 'failed') return;
			close.focus({ preventScroll: true });
			slide.state = 'loading';
			updateLoadState();
			slide.image.src = photos[index].src;
		}, { signal });
		close.addEventListener('click', () => dialog.close(), { signal });
		dialog.addEventListener('close', () => { if (!dialog.open) finishClose(); }, { signal });
		dialog.addEventListener('keydown', event => {
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
			event.preventDefault();
			step(event.key === 'ArrowLeft' ? -1 : 1);
		}, { signal });
		dialog.addEventListener('pointerdown', event => {
			if (event.pointerType !== 'touch') return;
			touches.add(event.pointerId);
			if (touches.size > 1) cancelSwipe();
		}, { signal, passive: true, capture: true });
		media.addEventListener('pointerdown', event => {
			if (!dialog.open || photos.length < 2 || !event.isPrimary || event.button !== 0 || touches.size > 1
				|| (window.visualViewport?.scale ?? 1) > 1.01) return;
			if (event.target instanceof Element && event.target.closest('button')) return;
			const origin = readOffset();
			motion?.cancel();
			imageHost.style.transform = `translate3d(${origin}px,0,0)`;
			swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, origin, started: event.timeStamp, horizontal: false };
		}, { signal, passive: true });
		window.addEventListener('pointermove', event => {
			if (!swipe || swipe.id !== event.pointerId) return;
			if ((window.visualViewport?.scale ?? 1) > 1.01) { cancelSwipe(); return; }
			const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
			if (!swipe.horizontal) {
				if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { cancelSwipe(); return; }
				if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
				swipe.horizontal = true;
				media.setPointerCapture(event.pointerId);
				media.dataset.dragging = '';
			}
			const width = media.clientWidth;
			const offset = Math.max(-width, Math.min(width, swipe.origin + dx));
			imageHost.style.transform = `translate3d(${offset}px,0,0)`;
			if (event.cancelable) event.preventDefault();
		}, { signal, passive: false });
		window.addEventListener('pointerup', event => {
			touches.delete(event.pointerId);
			if (swipe?.id !== event.pointerId) return;
			const dx = event.clientX - swipe.x;
			const speed = Math.abs(dx) / Math.max(1, event.timeStamp - swipe.started);
			const advance = swipe.horizontal && (Math.abs(dx) > Math.min(120, media.clientWidth * .18) || (Math.abs(dx) > 18 && speed > .48));
			if (advance) step(dx < 0 ? 1 : -1);
			else cancelSwipe();
		}, { signal });
		window.addEventListener('pointercancel', event => {
			touches.delete(event.pointerId);
			if (swipe?.id === event.pointerId) cancelSwipe();
		}, { signal });
		media.addEventListener('lostpointercapture', event => {
			if (event.target === media && swipe?.id === event.pointerId) cancelSwipe();
		}, { signal });
		media.addEventListener('dragstart', event => event.preventDefault(), { signal });
		window.addEventListener('blur', () => { touches.clear(); cancelSwipe(); }, { signal });
		const closeViewer = () => { if (dialog.open) dialog.close(); };
		document.addEventListener('folio:chapterchange', closeViewer, { signal });
		window.addEventListener('pagehide', closeViewer, { signal });
		this.cleanup = () => {
			controller.abort();
			if (dialog.open) dialog.close();
			finishClose();
		};
	}

	disconnectedCallback() { this.cleanup?.(); this.cleanup = undefined; }
}

if (!customElements.get('photo-viewer')) customElements.define('photo-viewer', PhotoViewer);
