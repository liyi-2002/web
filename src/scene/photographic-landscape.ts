import {
	LinearFilter, Mesh, NoToneMapping, OrthographicCamera, PlaneGeometry,
	Scene, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector2, WebGLRenderer,
} from 'three';
import { HOME_BACKDROP } from '../consts';

/** Apply pointer parallax to the background photograph. */
export function mountPhotographicLandscape(canvas: HTMLCanvasElement): () => void {
	let renderer: WebGLRenderer;
	try {
		renderer = new WebGLRenderer({ canvas, alpha: false, antialias: false, powerPreference: 'low-power' });
	} catch {
		canvas.dataset.scene = 'fallback';
		return () => {};
	}
	const mobile = window.matchMedia('(max-width: 720px)');
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	const scene = new Scene();
	const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
	camera.position.z = 1;
	renderer.toneMapping = NoToneMapping;
	renderer.outputColorSpace = SRGBColorSpace;
	const target = new Vector2();
	const pointer = new Vector2();
	const cover = new Vector2(1, 1);
	const motion = new Vector2();
	let frame = 0;
	let lastTime = 0;
	let disposed = false;
	let lostContext = false;
	let ready = false;
	let shaderFailed = false;

	const loader = new TextureLoader();
	function loadPhoto() {
		const texture = loader.load(mobile.matches ? HOME_BACKDROP.mobile : HOME_BACKDROP.desktop, () => {
			if (disposed || photo !== texture) return;
			ready = true;
			resize();
		}, undefined, () => {
			if (!disposed && photo === texture) canvas.dataset.scene = 'fallback';
		});
		texture.colorSpace = SRGBColorSpace;
		texture.minFilter = LinearFilter;
		texture.magFilter = LinearFilter;
		texture.generateMipmaps = false;
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile.matches ? 1.25 : 1.5));
		return texture;
	}
	let photo = loadPhoto();
	const material = new ShaderMaterial({
		name: 'photographic-landscape-parallax',
		depthTest: false, depthWrite: false, toneMapped: false,
		uniforms: { uPhoto: { value: photo }, uCover: { value: cover }, uMotion: { value: motion } },
		vertexShader: /* glsl */ `
			varying vec2 vUv;
			void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
		`,
		fragmentShader: /* glsl */ `
			uniform sampler2D uPhoto;
			uniform vec2 uCover, uMotion;
			varying vec2 vUv;
			void main() {
				// Overscan keeps the image edges outside the viewport.
				vec2 uv = (vUv - .5) * uCover / 1.035 + .5;
				uv += uMotion * .42;
				gl_FragColor = vec4(texture2D(uPhoto, uv).rgb, 1.);
				#include <colorspace_fragment>
			}
		`,
	});
	const geometry = new PlaneGeometry(2, 2);
	scene.add(new Mesh(geometry, material));
	renderer.debug.onShaderError = () => { shaderFailed = true; };

	function changePhoto() {
		ready = false;
		canvas.dataset.scene = 'loading';
		photo.dispose();
		photo = loadPhoto();
		material.uniforms.uPhoto.value = photo;
	}
	function resize() {
		if (disposed) return;
		const width = canvas.clientWidth || window.innerWidth;
		const height = canvas.clientHeight || window.innerHeight;
		const imageAspect = photo.image ? photo.image.width / photo.image.height : 1.5;
		const viewportAspect = width / height;
		cover.set(Math.min(viewportAspect / imageAspect, 1), Math.min(imageAspect / viewportAspect, 1));
		renderer.setSize(width, height, false);
		resume();
	}
	function render(now: number) {
		frame = 0;
		if (disposed || lostContext || document.hidden || !ready) return;
		const delta = Math.min(lastTime ? (now - lastTime) / 1000 : 1 / 60, .05);
		lastTime = now;
		pointer.lerp(target, 1 - Math.exp(-delta * 3.5));
		// Bound the movement in screen space, including narrow mobile crops.
		motion.set(pointer.x * cover.x * .008, pointer.y * cover.y * .005);
		try {
			renderer.render(scene, camera);
			if (shaderFailed) throw new Error('Photo backdrop shader compilation failed');
			canvas.dataset.scene = 'ready';
		} catch {
			dispose();
			canvas.dataset.scene = 'fallback';
			return;
		}
		// Stop rendering when the photo settles.
		if (pointer.distanceToSquared(target) > .000001) frame = requestAnimationFrame(render);
	}
	function resume() {
		if (!frame && ready && !disposed && !lostContext && !document.hidden && document.body.dataset.chapter === 'home') {
			lastTime = 0;
			frame = requestAnimationFrame(render);
		}
	}
	function move(event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		const strength = reducedMotion.matches ? .35 : 1;
		target.set((event.clientX / window.innerWidth * 2 - 1) * strength,
			(1 - event.clientY / window.innerHeight * 2) * strength);
		resume();
	}
	function center() { target.set(0, 0); resume(); }
	function visibility() {
		cancelAnimationFrame(frame);
		frame = 0;
		if (!document.hidden) resume();
	}
	function lost(event: Event) {
		event.preventDefault();
		lostContext = true;
		cancelAnimationFrame(frame);
		frame = 0;
		canvas.dataset.scene = 'fallback';
	}
	function restored() { lostContext = false; shaderFailed = false; resize(); }
	function dispose() {
		if (disposed) return;
		disposed = true;
		cancelAnimationFrame(frame);
		mobile.removeEventListener('change', changePhoto);
		window.removeEventListener('resize', resize);
		window.removeEventListener('pointermove', move);
		window.removeEventListener('blur', center);
		window.removeEventListener('pageshow', resume);
		document.removeEventListener('pointerleave', center);
		document.removeEventListener('visibilitychange', visibility);
		document.removeEventListener('folio:chapterchange', visibility);
		canvas.removeEventListener('webglcontextlost', lost);
		canvas.removeEventListener('webglcontextrestored', restored);
		geometry.dispose(); material.dispose(); photo.dispose(); renderer.dispose();
		canvas.dataset.scene = 'disposed';
	}
	mobile.addEventListener('change', changePhoto);
	window.addEventListener('resize', resize, { passive: true });
	window.addEventListener('pointermove', move, { passive: true });
	window.addEventListener('blur', center);
	window.addEventListener('pageshow', resume);
	document.addEventListener('pointerleave', center);
	document.addEventListener('visibilitychange', visibility);
	document.addEventListener('folio:chapterchange', visibility);
	canvas.addEventListener('webglcontextlost', lost);
	canvas.addEventListener('webglcontextrestored', restored);
	resize();
	return dispose;
}
