import { useEffect, useRef } from 'react';

export default function PhotographicBackdrop() {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		let cancelled = false;
		let dispose: (() => void) | undefined;
		function loadOnHome() {
			if (document.body.dataset.chapter !== 'home') return;
			document.removeEventListener('folio:chapterchange', loadOnHome);
			import('../scene/photographic-landscape').then(({ mountPhotographicLandscape }) => {
				if (!cancelled && canvas.current) dispose = mountPhotographicLandscape(canvas.current);
			}).catch(() => {
				if (!cancelled && canvas.current) canvas.current.dataset.scene = 'fallback';
			});
		}
		document.addEventListener('folio:chapterchange', loadOnHome);
		loadOnHome();
		return () => {
			cancelled = true;
			document.removeEventListener('folio:chapterchange', loadOnHome);
			dispose?.();
		};
	}, []);
	return <canvas ref={canvas} className="backdrop-canvas" data-scene="loading" aria-hidden="true" />;
}
