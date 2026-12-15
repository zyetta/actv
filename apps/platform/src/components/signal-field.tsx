import { useEffect, useRef } from "react";

const FRAME_MS = 1000 / 30;

const MAX_PARTICLES = 400;

interface Particle {
	r: number;
	angle: number;
	life: number;
}

interface Frame {
	focus: { x: number; y: number } | undefined;
	t: number;
	dt: number;
	width: number;
	height: number;
	spawned: { x: number; y: number }[];
	particles: Particle[];
}

function hash(a: number, b: number): number {
	const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
	return n - Math.floor(n);
}

const breath = (t: number) => 0.5 + 0.5 * Math.sin(t * 0.6);

const MATRIX = 6;
const TILT_X = 0.3;
const ARMS = 3;
const SPIRAL = Array.from({ length: 7000 }, (_, i) => ({
	arm: i % ARMS,
	along: hash(i, 7),
	scatter: (hash(i, 8) - 0.5) * 0.5,
	lift: (hash(i, 9) - 0.5) * 0.06,
}));
const FRAGMENTS = [
	{ radius: 1.9, speed: 0.16, phase: 0.3, tilt: 0.35 },
	{ radius: 2.6, speed: 0.1, phase: 2.4, tilt: -0.25 },
	{ radius: 3.3, speed: 0.07, phase: 4.6, tilt: 0.15 },
];

type Colors = { glow: string; flare: string; dot: string };

const SHADES = 8;

function paintGrid(
	canvas: HTMLCanvasElement,
	width: number,
	height: number,
	ratio: number,
	glow: string,
) {
	canvas.width = Math.round(width * ratio);
	canvas.height = Math.round(height * ratio);
	const context = canvas.getContext("2d");
	if (!context) return;
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	context.globalAlpha = 0.09;
	context.fillStyle = glow;
	for (let y = MATRIX / 2; y < height + MATRIX; y += MATRIX)
		for (let x = MATRIX / 2; x < width + MATRIX; x += MATRIX)
			context.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
}

function drawCore(
	context: CanvasRenderingContext2D,
	{ focus, t, dt, width, height, spawned, particles }: Frame,
	colors: Colors,
	grid: HTMLCanvasElement,
) {
	const cols = Math.ceil(width / MATRIX);
	const rows = Math.ceil(height / MATRIX);
	const light = new Float32Array(cols * rows);
	const tone = new Uint8Array(cols * rows);
	const scale = Math.min(height * 0.22, width * 0.08);
	const anchor = focus?.x ?? (width / height > 2.5 ? 0.7 : 0.5);
	const cx = width * anchor;
	const cy = height * (focus?.y ?? 0.5);
	const cosT = Math.cos(TILT_X);
	const sinT = Math.sin(TILT_X);
	const b = breath(t);
	const coreRadius = 1 + 0.05 * b;
	const outer = Math.max(
		4.75,
		(width * Math.max(anchor, 1 - anchor) * 1.05) / scale,
	);
	const count = Math.min(SPIRAL.length, Math.round(2400 * (outer / 4.75)));

	const plot = (
		x: number,
		y: number,
		z: number,
		value: number,
		kind: number,
	) => {
		const ty = y * cosT - z * sinT;
		const tz = y * sinT + z * cosT;
		const perspective = 4 / (4 + tz);
		const px = cx + x * scale * perspective;
		const py = cy + ty * scale * perspective;
		const col = Math.floor(px / MATRIX);
		const row = Math.floor(py / MATRIX);
		if (col < 0 || row < 0 || col >= cols || row >= rows) return;
		const behindCore =
			tz > 0 && Math.hypot(px - cx, py - cy) < scale * coreRadius * 0.98;
		if (kind !== 0 && behindCore) return;
		const index = row * cols + col;
		const shaded = value * (0.75 + 0.25 * perspective);
		if (shaded > (light[index] as number)) {
			light[index] = shaded;
			tone[index] = kind;
		}
	};

	const spin = t * 0.1;
	const radiusPx = scale * coreRadius;
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			const nx = ((col + 0.5) * MATRIX - cx) / radiusPx;
			const ny = ((row + 0.5) * MATRIX - cy) / radiusPx;
			const flat = nx * nx + ny * ny;
			if (flat > 1) continue;
			const nz = Math.sqrt(1 - flat);
			const lit = Math.max(0, -0.5 * nx - 0.6 * ny + 0.62 * nz);
			const longitude = Math.atan2(nx, nz) + spin;
			const band = Math.sin(longitude * 6 + Math.asin(ny) * 3) > 0.6 ? 0.12 : 0;
			const index = row * cols + col;
			light[index] = Math.min(1, 0.35 + 0.65 * lit + band);
			tone[index] = 0;
		}
	}

	for (let i = 0; i < count; i++) {
		const point = SPIRAL[i] as (typeof SPIRAL)[number];
		const flow = (point.along - (t * 0.045) / (outer - 1.35)) % 1;
		const r = 1.35 + (flow < 0 ? flow + 1 : flow) * (outer - 1.35);
		const angle =
			(point.arm / ARMS) * Math.PI * 2 +
			Math.log(r) * 2.6 -
			t * (0.22 / r) +
			point.scatter * (1 + r * 0.06);
		const brightness = Math.max(0, 1 - (r - 1.35) / (outer - 1.1)) ** 1.2;
		plot(
			Math.cos(angle) * r,
			point.lift * r,
			Math.sin(angle) * r,
			0.15 + 0.75 * brightness * (i % 5 === 0 ? 1 : 0.7),
			1,
		);
	}

	for (const fragment of FRAGMENTS) {
		for (let k = 0; k < 4; k++) {
			const angle = fragment.phase + t * fragment.speed - k * 0.14;
			const x = Math.cos(angle) * fragment.radius;
			const z = Math.sin(angle) * fragment.radius;
			const y = Math.sin(angle) * fragment.tilt * fragment.radius;
			plot(x, y, z, k === 0 ? 1 : 0.55 - k * 0.12, 2);
		}
	}

	const flatten = Math.sin(TILT_X) * 1.2;
	for (const { x, y } of spawned.splice(0)) {
		const u = x - cx;
		const v = (y - cy) / flatten;
		if (particles.length < MAX_PARTICLES)
			particles.push({ r: Math.hypot(u, v), angle: Math.atan2(v, u), life: 1 });
	}
	const surface = scale * coreRadius;
	for (let i = particles.length - 1; i >= 0; i--) {
		const p = particles[i] as Particle;
		p.r -= dt * (24 + 0.22 * p.r);
		p.angle += (dt * 120) / Math.max(p.r, 20);
		p.life -= dt * 0.12;
		if (p.r < surface || p.life <= 0) {
			particles.splice(i, 1);
			continue;
		}
		const px = cx + Math.cos(p.angle) * p.r;
		const py = cy + Math.sin(p.angle) * p.r * flatten;
		const behind =
			Math.sin(p.angle) < 0 && Math.hypot(px - cx, py - cy) < surface;
		const col = Math.floor(px / MATRIX);
		const row = Math.floor(py / MATRIX);
		if (behind || col < 0 || row < 0 || col >= cols || row >= rows) continue;
		const index = row * cols + col;
		light[index] = Math.max(
			light[index] as number,
			0.95 * Math.min(1, p.life * 2),
		);
		tone[index] = 2;
	}

	context.clearRect(0, 0, width, height);
	context.globalAlpha = 1;
	context.drawImage(grid, 0, 0, width, height);
	// One fill per colour and shade: per-cell fillRect calls made full-screen pages lag.
	const paths = new Map<string, Path2D>();
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			const index = row * cols + col;
			const value = light[index] as number;
			if (value < 0.05) continue;
			const kind = tone[index];
			const fill: keyof Colors =
				kind === 2 ? "flare" : kind === 0 && value > 0.6 ? "dot" : "glow";
			const shade = Math.min(SHADES - 1, Math.floor(value * SHADES));
			const key = `${fill}:${shade}`;
			let path = paths.get(key);
			if (!path) {
				path = new Path2D();
				paths.set(key, path);
			}
			const size = 1.6 + value * (MATRIX - 2.4);
			path.rect(
				col * MATRIX + (MATRIX - size) / 2,
				row * MATRIX + (MATRIX - size) / 2,
				size,
				size,
			);
		}
	}
	for (const [key, path] of paths) {
		const [fill, shade] = key.split(":") as [keyof Colors, string];
		context.globalAlpha = 0.25 + 0.75 * ((Number(shade) + 0.5) / SHADES);
		context.fillStyle = colors[fill];
		context.fill(path);
	}
	context.globalAlpha = 1;
}

export function SignalField({
	className,
	focus,
}: {
	className?: string;
	focus?: { x: number; y: number };
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const focusX = focus?.x;
	const focusY = focus?.y;

	useEffect(() => {
		const canvas = ref.current;
		const context = canvas?.getContext("2d");
		if (!canvas || !context) return;
		const css = getComputedStyle(canvas);
		const grid = document.createElement("canvas");
		const colors: Colors = {
			glow: css.getPropertyValue("--signal-glow").trim(),
			flare: css.getPropertyValue("--signal-flare").trim(),
			dot: css.getPropertyValue("--signal-dot").trim(),
		};
		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const spawned: { x: number; y: number }[] = [];
		const particles: Particle[] = [];
		let lastSpawn = { x: -1e9, y: -1e9 };
		let previous = 0;
		let width = 0;
		let height = 0;
		let frame = 0;
		let last = 0;

		const resize = () => {
			const ratio = window.devicePixelRatio || 1;
			width = canvas.clientWidth;
			height = canvas.clientHeight;
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			paintGrid(grid, width, height, ratio, colors.glow);
		};

		const track = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
			if (Math.hypot(x - lastSpawn.x, y - lastSpawn.y) < 6) return;
			lastSpawn = { x, y };
			for (let k = 0; k < 3; k++)
				spawned.push({
					x: x + (Math.random() - 0.5) * 28,
					y: y + (Math.random() - 0.5) * 28,
				});
		};

		const draw = (now: number) => {
			const t = now / 1000;
			const dt = previous ? Math.min(0.1, t - previous) : 0;
			previous = t;
			drawCore(
				context,
				{
					focus:
						focusX === undefined || focusY === undefined
							? undefined
							: { x: focusX, y: focusY },
					t,
					dt,
					width,
					height,
					spawned,
					particles,
				},
				colors,
				grid,
			);
		};

		const loop = (now: number) => {
			frame = requestAnimationFrame(loop);
			if (document.hidden || now - last < FRAME_MS) return;
			last = now;
			draw(now);
		};

		resize();
		const observer = new ResizeObserver(() => {
			resize();
			draw(performance.now());
		});
		observer.observe(canvas);
		if (still) draw(0);
		else {
			frame = requestAnimationFrame(loop);
			window.addEventListener("pointermove", track, { passive: true });
		}
		return () => {
			window.removeEventListener("pointermove", track);
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [focusX, focusY]);

	return (
		<canvas ref={ref} aria-hidden className={`${className ?? ""} block`} />
	);
}
