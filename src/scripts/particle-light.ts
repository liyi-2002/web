type RGB = readonly [number, number, number];
const SIZE = 48;
const palettes: { highlight: RGB; halo: RGB }[] = [
	{ highlight: [255, 255, 252], halo: [198, 216, 246] },
	{ highlight: [255, 225, 181], halo: [250, 146, 66] },
	{ highlight: [234, 218, 255], halo: [164, 125, 244] },
];
const focusProfiles = [
	{ width: .105, peak: 1.10, halo: .19 },
	{ width: .122, peak: .96, halo: .16 },
	{ width: .145, peak: .80, halo: .13 },
];
let cached: HTMLCanvasElement[][] | undefined;

function texture(color: number, focus: number): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = SIZE;
	const context = canvas.getContext('2d');
	if (!context) return canvas;
	const pixels = context.createImageData(SIZE, SIZE);
	const palette = palettes[color];
	const profile = focusProfiles[focus];
	const coreFalloff = 1 / (2 * profile.width * profile.width);
	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) {
			const px = (x + .5 - SIZE / 2) / (SIZE / 2);
			const py = (y + .5 - SIZE / 2) / (SIZE / 2);
			const radiusSquared = px * px + py * py;
			const core = profile.peak * Math.exp(-radiusSquared * coreFalloff);
			const halo = profile.halo * Math.exp(-radiusSquared / .073);
			const alpha = Math.min(1, core + halo);
			const highlight = core / (core + halo);
			const offset = (y * SIZE + x) * 4;
			for (let channel = 0; channel < 3; channel++) {
				pixels.data[offset + channel] = palette.halo[channel] + (palette.highlight[channel] - palette.halo[channel]) * highlight;
			}
			pixels.data[offset + 3] = Math.round(alpha * 255);
		}
	}
	context.putImageData(pixels, 0, 0);
	return canvas;
}

/** Cache each hue at three optical depths. */
export function createParticleLights() {
	if (!cached) {
		cached = palettes.map((_, color) => focusProfiles.map((_, focus) => texture(color, focus)));
	}
	return cached;
}
