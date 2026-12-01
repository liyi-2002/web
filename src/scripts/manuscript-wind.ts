type Point = { x: number; y: number };
type Stock = { ink: HTMLCanvasElement; tone: number };
type Leaf = {
  stock: Stock; x: number; y: number; vx: number; vy: number; age: number;
  width: number; aspect: number; phase: number; rhythm: number; stiffness: number; bend: number; drift: number; draft: number;
};

const random = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function readStock(sheet: Element, index: number): Stock {
  const ink = document.createElement('canvas');
  ink.width = 360;
  ink.height = 434;
  const pen = ink.getContext('2d')!;
  pen.scale(2, 2);
  pen.lineCap = pen.lineJoin = 'round';
  pen.lineWidth = 1.1;
  pen.strokeStyle = '#66685f';
  pen.filter = 'blur(.55px)';
  for (const path of sheet.querySelectorAll('path')) {
    pen.globalAlpha = Number(path.getAttribute('opacity') ?? .72);
    pen.stroke(new Path2D(path.getAttribute('d')!));
  }
  return { ink, tone: 248 - index % 4 * 2 };
}

function drawLeaf(ctx: CanvasRenderingContext2D, leaf: Leaf, time: number) {
  const { age, phase, bend } = leaf;
  const freed = clamp(age / .75, 0, 1);
  const beat = time * leaf.rhythm + phase;
  const yaw = freed * (1.14 * Math.sin(beat) + .56 * Math.sin(beat * .48 + phase)) + leaf.draft * .55;
  const roll = .045 + freed * (.63 * Math.sin(beat * .69) + .38 * leaf.vx) + leaf.draft * .19;
  const pitch = freed * (.12 + .55 * Math.sin(beat * 1.25 + .6));
  const w = leaf.width * Math.max(.58, 1 - age * .047);
  const h = w * leaf.aspect;
  const steps = clamp(Math.ceil(w / 12), 3, 8);
  const top: Point[] = [], bottom: Point[] = [];

  // Project a flexible strip; the corner facing the gust lifts before the opposite edge.
  function project(u: number, v: number): Point {
    const axis = yaw + v * bend * .58;
    const arc = Math.abs(bend) < .001 ? .001 : bend;
    const x = w * (Math.sin(axis + arc * u) - Math.sin(axis)) / arc;
    const z = w * (Math.cos(axis) - Math.cos(axis + arc * u)) / arc;
    const y = v * h * Math.cos(pitch) - z * Math.sin(pitch);
    const perspective = 700 / (700 - z * Math.cos(pitch) - v * h * Math.sin(pitch));
    return { x: leaf.x + (x * Math.cos(roll) - y * Math.sin(roll)) * perspective,
      y: leaf.y + (x * Math.sin(roll) + y * Math.cos(roll)) * perspective };
  }
  for (let i = 0; i <= steps; i++) {
    top.push(project(i / steps - .5, -.5));
    bottom.push(project(i / steps - .5, .5));
  }
  const outline = new Path2D();
  outline.moveTo(top[0].x, top[0].y);
  for (const p of top) outline.lineTo(p.x, p.y);
  for (let i = steps; i >= 0; i--) outline.lineTo(bottom[i].x, bottom[i].y);
  outline.closePath();
  const gradient = ctx.createLinearGradient(top[0].x, top[0].y, top[steps].x, top[steps].y);
  for (let i = 0; i <= 4; i++) {
    const shade = Math.round(leaf.stock.tone - 13 * (1 - Math.cos(yaw + bend * (i / 4 - .5) + .42)));
    gradient.addColorStop(i / 4, `rgb(${shade + 2},${shade + 1},${shade - 4})`);
  }
  ctx.fillStyle = gradient;
  ctx.fill(outline);
  ctx.strokeStyle = '#74786e39';
  ctx.lineWidth = .65;
  ctx.stroke(outline);

  const stripWidth = leaf.stock.ink.width / steps;
  ctx.save();
  ctx.clip(outline);
  for (let i = 0; i < steps; i++) {
    const a = top[i], b = top[i + 1], d = bottom[i], c = bottom[i + 1];
    const dx = ((b.x - a.x) + (c.x - d.x)) / 2, dy = ((b.y - a.y) + (c.y - d.y)) / 2;
    if (dx * (d.y - a.y) - dy * (d.x - a.x) <= 0) continue;
    ctx.save();
    const inkHeight = leaf.stock.ink.height;
    ctx.transform(dx / stripWidth, dy / stripWidth, (d.x - a.x) / inkHeight, (d.y - a.y) / inkHeight, a.x, a.y);
    ctx.drawImage(leaf.stock.ink, i * stripWidth, 0, stripWidth, inkHeight, 0, 0, stripWidth, inkHeight);
    ctx.restore();
  }
  ctx.restore();
}

export function mountManuscriptWind(scene: HTMLElement) {
  const canvas = scene.querySelector<HTMLCanvasElement>('[data-wind-canvas]')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const template = scene.querySelector<HTMLTemplateElement>('[data-loose-sheets]')!;
  let stocks: Stock[] = [];
  let leaves: Leaf[] = [];
  let width = 0, height = 0, paperWidth = 0, nextStock = 0;
  let frame = 0, last = 0, lastSweep = -Infinity, motionUntil = 0;
  let count = 0, sceneTime = 0;
  let pointer: (Point & { time: number }) | null = null;
  const active = () => document.body.dataset.chapter === 'notes' && !document.hidden
    && !document.querySelector('dialog[open]') && width > 0 && height > 0;

  function makeLeaf(x: number, y: number, age: number, push = 0): Leaf {
    if (!stocks.length) stocks = Array.from(template.content.querySelectorAll('.manuscript'), readStock);
    const distance = Math.random();
    return { stock: stocks[nextStock++ % stocks.length], x, y, vx: 0, vy: age ? .13 : 0, age,
      width: paperWidth * (.17 + .39 * distance * distance), aspect: random(.88, 1.48),
      phase: random(0, 2 * Math.PI), rhythm: random(1.25, 2.85), stiffness: random(.7, 1.4),
      bend: age ? random(-1, 1) : .01, drift: random(-.09, .11), draft: push };
  }
  function tick(now: number) {
    frame = 0;
    if (!active()) return;
    if (last && now - last < 1000 / 32) { frame = requestAnimationFrame(tick); return; }
    const dt = last ? Math.min(.08, (now - last) / 1000) : .016;
    last = now;
    sceneTime += dt;
    ctx!.clearRect(0, 0, width, height);
    for (const p of leaves) {
      p.age += dt;
      const sail = clamp((p.age - .28) / .85, 0, 1);
      const gust = Math.sin(sceneTime * 1.12 + p.y / height * 4.8);
      const sway = Math.sin(p.age * p.rhythm + p.phase);
      const drag = 1 - Math.exp(-dt * 2.4);
      p.vx += ((p.drift + .22 * gust + .13 * sway + .42 * p.draft) * sail - p.vx) * drag;
      p.vy += ((.10 + .05 * gust + .08 / p.stiffness + .05 * sway + .10 * Math.abs(p.draft)) * sail - p.vy) * drag;
      p.draft *= Math.exp(-dt * 1.6);
      p.x += p.vx * width * dt;
      p.y -= p.vy * height * dt;
      const peel = Math.min(1, p.age * 5) * Math.exp(-p.age * 1.8);
      p.bend += ((2.7 * peel + sail * (1.35 * sway + .8 * gust) + p.draft) / p.stiffness - p.bend) * drag;
      drawLeaf(ctx!, p, sceneTime);
    }
    leaves = leaves.filter(p => p.y > -p.width && p.x > -p.width && p.x < width + p.width);
    while (leaves.length < count) {
      leaves.push(makeLeaf(width * random(.08, .92), height + paperWidth * .26, 1));
    }
    if (!reduced.matches || now < motionUntil) frame = requestAnimationFrame(tick);
    else last = 0;
  }
  function wake() {
    if (!frame && active()) { last = 0; frame = requestAnimationFrame(tick); }
  }
  function sync() {
    cancelAnimationFrame(frame);
    frame = 0; pointer = null; leaves = []; motionUntil = 0;
    width = canvas.clientWidth; height = canvas.clientHeight;
    const compact = height < 170 || width < 175;
    paperWidth = compact ? Math.min(width * .35, height * .36) : Math.min(width * .63, height * .3, 256);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!active()) return;
    count = compact ? 13 : 24;
    // Stagger the initial positions so a chapter opens onto a breeze already in progress.
    for (let i = 0; i < count; i++) {
      const y = (i + Math.random()) / count;
      leaves.push(makeLeaf(width * random(.1, .91), height * (.04 + .9 * y), 1 + (1 - y) * 3));
    }
    wake();
  }
  function disturb(e: PointerEvent) {
    if (!active() || !e.isPrimary) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const previous = pointer;
    pointer = { x, y, time: e.timeStamp };
    const tap = e.type === 'pointerdown';
    if (!tap && (!previous || e.timeStamp - previous.time > 220)) return;
    const dx = previous ? x - previous.x : 0, dy = previous ? y - previous.y : 0;
    if (!tap && Math.hypot(dx, dy) < 2) return;
    const speed = previous ? dx / Math.max(10, e.timeStamp - previous.time) : 0;
    const push = clamp(tap ? (x < width * .49 ? .8 : -.8) : speed, -2.2, 2.2);
    for (const p of leaves) {
      const radius = Math.max(p.width * 1.7, Math.min(width, height) * .22);
      const near = Math.max(0, 1 - Math.hypot(x - p.x, y - p.y) / radius);
      p.draft = clamp(p.draft + push * near * .4, -2, 2);
    }
    if ((tap || Math.hypot(dx, dy) > 4) && performance.now() - lastSweep > 650) {
      for (let i = 0; i < 3 && leaves.length < count + 5; i++)
        leaves.push(makeLeaf(clamp(x + paperWidth * random(-.3, .3), 0, width), height + paperWidth * .22, 1, push));
      lastSweep = performance.now();
    }
    motionUntil = performance.now() + 650;
    wake();
  }
  scene.addEventListener('pointerdown', disturb, { signal, passive: true });
  scene.addEventListener('pointermove', disturb, { signal, passive: true });
  scene.addEventListener('pointerleave', () => { pointer = null; }, { signal });
  document.addEventListener('folio:chapterchange', sync, { signal });
  document.addEventListener('folio:overlay', sync, { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  reduced.addEventListener('change', sync, { signal });
  const resize = new ResizeObserver(sync);
  resize.observe(canvas);
  sync();
  return () => { controller.abort(); resize.disconnect(); cancelAnimationFrame(frame); };
}
