<script lang="ts">
	import type { StatsTimeSeriesPoint } from '#lib/api/types.ts';
	import { fmtDateTime } from '#lib/format.ts';

	interface Props {
		points: StatsTimeSeriesPoint[];
		interval: 'minute' | 'hour' | 'day' | 'week';
	}
	let { points, interval }: Props = $props();

	// Per-instance layout state so the overview and the drill-down chart can
	// both be on screen (each measures its own column width).
	let chartWidth = $state(0);
	const dense = $derived(points.length > 0 && chartWidth / points.length < 48);
	// Vertical band sized to the longest label: hour/minute labels are 5 chars,
	// date labels 10; upright fits in 30px.
	const bandH = $derived(dense ? (interval === 'hour' || interval === 'minute' ? 64 : 121) : 30);

	const reqMax = $derived(points.reduce((m, p) => Math.max(m, p.request_count ?? 0), 0));
	const errMax = $derived(points.reduce((m, p) => Math.max(m, p.error_count ?? 0), 0));

	/** Round up to a chart-friendly max (1/2/5 × 10^n). */
	function niceMax(v: number): number {
		if (v <= 0) return 1;
		const pow = Math.pow(10, Math.floor(Math.log10(v)));
		const n = v / pow;
		return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
	}

	// y-axis ticks at 0/25/50/75/100% of the max (bar area is 150px tall).
	const yMax = $derived(niceMax(reqMax));
	const yTicks = $derived(
		[0, 0.25, 0.5, 0.75, 1].map((f) => ({ pct: f * 100, top: 150 - f * 150, label: String(Math.round(yMax * f)) }))
	);
	// Errors keep their own right-side scale (typical error rates would make
	// same-scale bars invisible); the red bars read against the right axis.
	const errAxisMax = $derived(niceMax(errMax));
	const errTicks = $derived(
		[0, 0.25, 0.5, 0.75, 1].map((f) => ({ pct: f * 100, top: 150 - f * 150, label: String(Math.round(errAxisMax * f)) }))
	);

	/** x tick content: hour/minute labels HH:MM; day/week the full YYYY-MM-DD. */
	function tickLabel(p: StatsTimeSeriesPoint, iv: string): string {
		const ts = p.timestamp;
		if (!ts) return '';
		return iv === 'hour' || iv === 'minute' ? ts.slice(11, 16) : ts.slice(0, 10);
	}
</script>

<div class="meta">
	<span class="legend-item"><i class="swatch req"></i>Requests</span>
	<span class="legend-item"><i class="swatch err"></i>Errors</span>
	{#if points.length > 0 && errMax === 0}<span class="legend-note">0 errors in range</span>{/if}
</div>

<div class="plot">
	<div class="yaxis" aria-hidden="true">
		{#each yTicks as t (t.pct)}
			<span class="ytick" style:top={`${t.top}px`}>{t.label}</span>
		{/each}
	</div>
	<div class="scroll">
		<div class="chart" style:height={`${150 + bandH}px`} bind:clientWidth={chartWidth}>
			{#each points as p (p.timestamp)}
				<div
					class="col"
					title={`${fmtDateTime(p.timestamp)} · ${p.request_count ?? 0} req${p.error_count ? ` · ${p.error_count} err` : ''}`}
				>
					<div class="bar-wrap">
						<div class="bar" style:height={`${Math.max(((p.request_count ?? 0) / yMax) * 100, 1)}%`}></div>
						{#if errMax > 0}
							<div class="bar err" style:height={`${Math.max(((p.error_count ?? 0) / errAxisMax) * 100, 1)}%`}></div>
						{/if}
					</div>
					<!-- band reserves label height and anchors the label at the bottom;
					     .xlabel is absolute (out of flow) so it never widens the column -->
					<div class="xtick" class:rot={dense} style:height={`${bandH}px`}>
						<span class="xlabel" class:rot={dense}>{tickLabel(p, interval)}</span>
					</div>
				</div>
			{/each}
			<div class="grid" aria-hidden="true">
				{#each yTicks as t (t.pct)}
					<div class="hline" style:top={`${t.top}px`}></div>
				{/each}
			</div>
		</div>
	</div>
	<div class="yaxis err" aria-hidden="true">
		{#each errTicks as t (t.pct)}
			<span class="ytick err-tick" style:top={`${t.top}px`}>{t.label}</span>
		{/each}
	</div>
</div>

<style>
	.meta {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: var(--sp-3);
		font-size: 12px;
	}
	.legend-item {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--muted);
	}
	.swatch {
		display: inline-block;
		width: 9px;
		height: 9px;
		border-radius: 2px;
	}
	.swatch.req {
		background: var(--accent);
		opacity: 0.85;
	}
	.swatch.err {
		background: var(--error);
	}
	.legend-note {
		color: var(--muted);
		font-style: italic;
	}
	.plot {
		display: flex;
		align-items: flex-start;
		margin-top: var(--sp-2);
	}
	.yaxis {
		position: relative;
		width: 42px;
		height: 150px; /* bar area = chart height minus the label band */
		flex: none;
	}
	.ytick {
		position: absolute;
		right: 8px;
		transform: translateY(-50%);
		font-size: 9px;
		font-family: var(--mono);
		color: var(--muted);
	}
	.yaxis.err {
		width: 34px;
	}
	.err-tick {
		left: 6px;
		right: auto;
		color: var(--error);
		opacity: 0.8;
	}
	.scroll {
		position: relative;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
	}
	.chart {
		position: relative;
		display: flex;
		gap: 4px;
		width: max-content;
		min-width: 100%;
	}
	/* horizontal gridlines span the full content width and scroll with the bars */
	.grid {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		height: 150px;
		pointer-events: none;
		z-index: 0;
	}
	.hline {
		position: absolute;
		left: 0;
		right: 0;
		border-top: 1px solid var(--border);
	}
	.col {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		flex: 1 0 32px; /* grow to fill when few bars; never shrink below 32px */
		min-width: 0;
		height: 100%;
	}
	.bar-wrap {
		flex: 1;
		width: 100%;
		display: flex;
		align-items: flex-end;
		gap: 2px;
	}
	.bar {
		flex: 1;
		min-width: 0;
		background: var(--accent);
		opacity: 0.85;
		border-radius: 2px 2px 0 0;
		min-height: 1px;
	}
	/* error series: thinner, tinted red, scaled to its own max */
	.bar.err {
		flex: none;
		width: 8px;
		background: var(--error);
		opacity: 0.9;
	}
	/* Band: reserves the label height below the bars, stretches the full column
	   width, and is the positioning context for the label (which stays out of
	   flow so it never contributes to column width). Height comes from the
	   inline style (bandH) so it tracks the label content. */
	.xtick {
		position: relative;
		align-self: stretch;
	}
	/* Label: absolutely positioned (out of flow) and centered on the column. */
	.xlabel {
		position: absolute;
		left: 50%;
		top: 8px;
		transform: translateX(-50%);
		font-size: 11px;
		line-height: 1;
		color: var(--muted);
		white-space: nowrap;
		text-align: center;
		pointer-events: none;
	}
	.xlabel.rot {
		top: 5px;
		writing-mode: vertical-rl;
		text-orientation: sideways;
		transform: translateX(-50%) rotate(180deg);
		line-height: 1.05;
	}
</style>
