type BentPrint = {
	side: number;
	filter: SVGFilterElement;
	displace: SVGFEDisplacementMapElement;
	limit: number;
	amount: number;
};

// Within this angle the prints are on the front of the wall and stay flat.
const startOfTurn = .48;
const smooth = (x: number) => {
	const t = Math.max(0, Math.min(1, x));
	return t * t * (3 - 2 * t);
};

export function createGalleryBend(template: SVGFilterElement, cards: HTMLElement[], visible: () => Map<number, number>) {
	const active = new Map<number, BentPrint>();
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	let drive = 0, frame = 0, lastTime = 0, lastInput = 0;

	function attach(index: number, side: number) {
		const card = cards[index];
		const filter = template.cloneNode(true) as SVGFilterElement;
		filter.removeAttribute('data-turn-template');
		filter.id = 'photo-turn-' + index;
		const ratio = Number(card.style.getPropertyValue('--print-ratio'));
		const variation = Math.sin((index + 1) * 2.4);
		const fold = .5 + side * (.1 + .08 * variation) + .045 * (ratio - 1);
		const twist = side * (.24 + .18 * variation);
		// An off-centre bow and a slight diagonal pull give each corner a different reach.
		const profile = Array.from({ length: 33 }, (_, i) => {
			const y = i / 32;
			const distance = Math.abs(y - fold) / (y < fold ? fold : 1 - fold);
			return (.47 + .33 * smooth(distance) + twist * (y - fold)).toFixed(4);
		});
		filter.querySelector('feFuncR')!.setAttribute('tableValues', profile.join(' '));
		template.after(filter);
		card.style.setProperty('--gallery-bend-filter', `url("#${filter.id}")`);
		card.dataset.bending = '';
		const print = {
			side, filter, displace: filter.querySelector('feDisplacementMap')!,
			limit: Math.max(12, Math.min(32, card.offsetWidth * .24)), amount: 0,
		};
		active.set(index, print);
		return print;
	}
	function detach(index: number, print: BentPrint) {
		delete cards[index].dataset.bending;
		cards[index].style.removeProperty('--gallery-bend-filter');
		print.filter.remove();
		active.delete(index);
	}
	function reset() {
		cancelAnimationFrame(frame);
		frame = lastTime = drive = 0;
		for (const [index, print] of active) detach(index, print);
	}
	function render(now: number) {
		const elapsed = lastTime ? Math.min(64, now - lastTime) : 16;
		lastTime = now;
		if (now - lastInput > 60) drive = 0;
		const positions = visible();
		for (const [index, print] of active) {
			const angle = positions.get(index) ?? 0;
			if (angle * print.side <= startOfTurn) detach(index, print);
		}
		for (const [index, angle] of positions) {
			const turn = smooth((Math.abs(angle) - startOfTurn) / .35);
			if (!turn || (!drive && !active.has(index))) continue;
			const side = Math.sign(angle);
			const print = active.get(index) ?? attach(index, side);
			const entering = drive * side < 0;
			const limit = reduced.matches ? Math.min(6, print.limit) : print.limit;
			const target = limit * 2.5 * drive * side * turn * (entering ? .82 : 1);
			const response = drive ? (entering ? 26 : 46) : 60;
			print.amount += (target - print.amount) * (1 - Math.exp(-elapsed / response));
			if (!drive && Math.abs(print.amount) < .12) detach(index, print);
			else print.displace.scale.baseVal = print.amount;
		}
		if (drive || active.size) frame = requestAnimationFrame(render);
		else frame = lastTime = 0;
	}
	return {
		move(speed: number) {
			drive = Math.abs(speed) > .025 ? Math.tanh(speed / 1.15) : 0;
			lastInput = performance.now();
			if (drive && !frame) frame = requestAnimationFrame(render);
		},
		release() { drive = 0; },
		reset,
	};
}
