<script lang="ts">
	import type { StatsTopEntry } from '#lib/api/types.ts';
	import { donutColor } from './donut-colors';

	interface Props {
		items: StatsTopEntry[];
	}
	let { items }: Props = $props();

	const R = 45;
	const CX = 60;
	const CY = 60;
	const point = (f: number) => {
		const a = 2 * Math.PI * (f - 0.25); // fraction 0 → 12 o'clock, clockwise
		return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a) };
	};
	// Each slice is an explicit arc spanning exactly its share of the circle,
	// so the slices always fill 100% (no dash-pattern wiggle room).
	const segs = $derived.by(() => {
		const total = items.reduce((a, e) => a + (e.count ?? 0), 0);
		if (total <= 0) return [];
		const out: { d: string; color: string; label: string; count: number; pct: number }[] = [];
		let cum = 0;
		items.forEach((e, i) => {
			const count = e.count ?? 0;
			if (count <= 0) return;
			const frac = count / total;
			if (frac >= 1 - 1e-9) {
				// A single 360° arc from a point to itself is degenerate, so a
				// full-circle slice becomes two semicircles.
				const pTop = point(cum);
				const pBot = point(cum + 0.5);
				out.push({
					d: `M ${pTop.x.toFixed(2)} ${pTop.y.toFixed(2)} A ${R} ${R} 0 0 1 ${pBot.x.toFixed(2)} ${pBot.y.toFixed(2)} A ${R} ${R} 0 0 1 ${pTop.x.toFixed(2)} ${pTop.y.toFixed(2)}`,
					color: donutColor(i),
					label: e.value ?? '',
					count,
					pct: 100
				});
			} else {
				const p0 = point(cum);
				const p1 = point(cum + frac);
				out.push({
					d: `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${R} ${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
					color: donutColor(i),
					label: e.value ?? '',
					count,
					pct: Math.round(frac * 100)
				});
			}
			cum += frac;
		});
		return out;
	});
</script>

<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="Share of the listed items">
	<circle class="ring" cx={CX} cy={CY} r={R} />
	{#each segs as s (s.label + s.pct)}
		<path class="seg" d={s.d} style:stroke={s.color}>
			<title>{s.label} · {s.count} · {s.pct}%</title>
		</path>
	{/each}
</svg>

<style>
	.donut {
		width: 150px;
		height: 150px;
		flex: none;
	}
	.ring {
		fill: none;
		stroke: var(--border);
		stroke-width: 18;
	}
	.seg {
		fill: none;
		stroke-width: 18;
		stroke-linecap: butt;
	}
</style>
