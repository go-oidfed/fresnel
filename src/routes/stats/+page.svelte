<script lang="ts">
	import { onMount } from 'svelte';
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import { authHeaders } from '$lib/api/auth.svelte';
	import { config } from '$lib/config.svelte';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import { fmtDateTime } from '$lib/format';
	import type { StatsSummary, StatsTopEntry, StatsTimeSeriesPoint, StatsLatency, StatsDaily } from '$lib/api/types';

	const HOUR = 3_600_000;

	interface SummaryResponse {
		from: string;
		to: string;
		summary: StatsSummary;
	}
	interface TopResponse {
		from: string;
		to: string;
		endpoints?: StatsTopEntry[];
		clients?: StatsTopEntry[];
		countries?: StatsTopEntry[];
		user_agents?: StatsTopEntry[];
	}
	interface TimeseriesResponse {
		from: string;
		to: string;
		timeseries: StatsTimeSeriesPoint[];
	}
	interface LatencyResponse {
		from: string;
		to: string;
		latency: StatsLatency;
	}
	interface DailyResponse {
		from: string;
		to: string;
		daily: StatsDaily[];
	}

	type RangeKey = '24h' | '7d' | '30d' | '90d' | 'custom';

	let range = $state<RangeKey>('24h');
	let fromInput = $state('');
	let toInput = $state('');
	let interval = $state<'hour' | 'day' | 'week'>('hour');

	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let summary = $state<StatsSummary | null>(null);
	let rangeText = $state('');
	let tops = $state<Record<string, StatsTopEntry[]>>({});
	let timeseries = $state<StatsTimeSeriesPoint[]>([]);
	let latency = $state<StatsLatency | null>(null);
	let daily = $state<StatsDaily[]>([]);

	const TOP_SECTIONS: { key: string; title: string }[] = [
		{ key: 'endpoints', title: 'Top endpoints' },
		{ key: 'clients', title: 'Top client IPs' },
		{ key: 'countries', title: 'Top countries' },
		{ key: 'user-agents', title: 'Top user agents' }
	];

	function toIso(v: string): string {
		return v ? new Date(v).toISOString() : '';
	}

	function query(): { from: string; to: string } {
		if (range === 'custom') return { from: toIso(fromInput), to: toIso(toInput) };
		const now = Date.now();
		const span =
			range === '90d' ? 90 * 24 * HOUR : range === '7d' ? 7 * 24 * HOUR : range === '30d' ? 30 * 24 * HOUR : 24 * HOUR;
		return { from: new Date(now - span).toISOString(), to: new Date(now).toISOString() };
	}

	async function load(): Promise<void> {
		loading = true;
		error = null;
		const q = query();
		try {
			const [sum, end, cli, cou, ua, ts, lat, day] = await Promise.all([
				apiFetch<SummaryResponse>('GET', '/stats/summary', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/endpoints', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/clients', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/countries', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/user-agents', { query: q }),
				apiFetch<TimeseriesResponse>('GET', '/stats/timeseries', { query: { ...q, interval } }),
				apiFetch<LatencyResponse>('GET', '/stats/latency', { query: q }),
				apiFetch<DailyResponse>('GET', '/stats/daily', { query: q })
			]);
			summary = sum.summary ?? null;
			rangeText = sum.from && sum.to ? `${fmtDateTime(sum.from)} → ${fmtDateTime(sum.to)}` : '';
			tops = {
				endpoints: end.endpoints ?? [],
				clients: cli.clients ?? [],
				countries: cou.countries ?? [],
				'user-agents': ua.user_agents ?? []
			};
			timeseries = ts.timeseries ?? [];
			latency = lat.latency ?? null;
			daily = day.daily ?? [];
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	const tsMax = $derived(timeseries.reduce((m, p) => Math.max(m, p.request_count ?? 0), 0));

	// Width of the rendered chart; drives whether x labels fit upright or are rotated 90°.
	let chartWidth = $state(0);
	const dense = $derived(timeseries.length > 0 && chartWidth / timeseries.length < 48);
	// Vertical band height sized to the longest label: hour labels are 5 chars,
	// date labels 10; upright fits in 30px.
	const bandH = $derived(dense ? (interval === 'hour' ? 64 : 121) : 30); // 5px gap + content height

	/** Round up to a chart-friendly axis max (1/2/5 × 10^n). */
	function niceMax(v: number): number {
		if (v <= 0) return 1;
		const pow = Math.pow(10, Math.floor(Math.log10(v)));
		const n = v / pow;
		return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
	}

	/** y-axis ticks at 0/25/50/75/100% of the axis max (bar area is 150px tall). */
	const yMax = $derived(niceMax(tsMax));
	const yTicks = $derived(
		[0, 0.25, 0.5, 0.75, 1].map((f) => ({ pct: f * 100, top: 150 - f * 150, label: String(Math.round(yMax * f)) }))
	);

	/** x tick content: hour labels HH:MM; day/week labels the full YYYY-MM-DD. */
	function tickLabel(p: StatsTimeSeriesPoint, iv: string): string {
		const ts = p.timestamp;
		if (!ts) return '';
		return iv === 'hour' ? ts.slice(11, 16) : ts.slice(0, 10);
	}

	async function exportCsv(): Promise<void> {
		const q = query();
		const params = new URLSearchParams();
		if (q.from) params.set('from', q.from);
		if (q.to) params.set('to', q.to);
		params.set('format', 'csv');
		try {
			const res = await fetch(`${config().value.admin.apiBase}/stats/export?${params}`, { headers: authHeaders() });
			if (!res.ok) throw new Error(`export failed (HTTP ${res.status})`);
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `fresnel-stats-${new Date(q.from).toISOString().slice(0, 19)}.csv`;
			a.click();
			URL.revokeObjectURL(url);
		} catch (e) {
			error = e instanceof Error ? new ApiError(0, { error: 'error', error_description: e.message }) : error;
		}
	}

	onMount(() => {
		load();
	});
</script>

<div class="page">
	<div class="page-header">
		<h1>Stats</h1>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={exportCsv} disabled={loading}>Export CSV</button>
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="rangebar">
		<div class="seg">
			{#each ['24h', '7d', '30d', '90d'] as r (r)}
				<button class="seg-btn" class:active={range === r} onclick={() => ((range = r as RangeKey), load())}>{r}</button>
			{/each}
			<button class="seg-btn" class:active={range === 'custom'} onclick={() => (range = 'custom')}>custom</button>
		</div>
		{#if range === 'custom'}
			<span class="range-fields">
				<input class="input" type="datetime-local" bind:value={fromInput} aria-label="From" />
				<span class="muted">→</span>
				<input class="input" type="datetime-local" bind:value={toInput} aria-label="To" />
				<button class="btn btn-sm" onclick={load}>Apply</button>
			</span>
		{/if}
		{#if rangeText}<span class="muted range-note mono">{rangeText}</span>{/if}
	</div>

	{#if summary}
		<div class="cards">
			<div class="card stat">
				<div class="k">Requests</div>
				<div class="v mono">{summary.total_requests ?? 0}</div>
			</div>
			<div class="card stat">
				<div class="k">Errors</div>
				<div class="v mono">
					{summary.total_errors ?? 0}
					{#if summary.error_rate != null}<span class="muted sub">({(summary.error_rate * 100).toFixed(2)}%)</span>{/if}
				</div>
			</div>
			<div class="card stat">
				<div class="k">Avg latency</div>
				<div class="v mono">{summary.avg_latency_ms != null ? `${summary.avg_latency_ms.toFixed(1)} ms` : '—'}</div>
			</div>
			<div class="card stat">
				<div class="k">p95 latency</div>
				<div class="v mono">{summary.p95_latency_ms != null ? `${summary.p95_latency_ms} ms` : '—'}</div>
			</div>
			<div class="card stat">
				<div class="k">Unique clients</div>
				<div class="v mono">{summary.unique_clients ?? 0}</div>
			</div>
			<div class="card stat">
				<div class="k">User agents</div>
				<div class="v mono">{summary.unique_user_agents ?? 0}</div>
			</div>
		</div>
	{/if}

	{#if timeseries.length > 0}
		<div class="card">
			<div class="card-head">
				<h2>Requests over time</h2>
				<div class="seg">
					{#each ['hour', 'day', 'week'] as iv (iv)}
						<button class="seg-btn" class:active={interval === iv} onclick={() => ((interval = iv as typeof interval), load())}>{iv}</button>
					{/each}
				</div>
			</div>
			{#if tsMax > 0}
				<div class="plot">
					<div class="yaxis" aria-hidden="true">
						{#each yTicks as t (t.pct)}
							<span class="ytick" style:top={`${t.top}px`}>{t.label}</span>
						{/each}
					</div>
					<div class="scroll">
						<div class="chart" style:height={`${150 + bandH}px`} bind:clientWidth={chartWidth}>
							{#each timeseries as p (p.timestamp)}
								<div class="col" title={`${fmtDateTime(p.timestamp)} · ${p.request_count} req${p.error_count ? ` · ${p.error_count} err` : ''}`}>
									<div class="bar-wrap">
										<div class="bar" style:height={`${Math.max(((p.request_count ?? 0) / tsMax) * 100, 1)}%`}></div>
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
				</div>
			{:else}
				<p class="muted">No requests in range.</p>
			{/if}
		</div>
	{/if}

	<div class="grid2">
		{#each TOP_SECTIONS as sec (sec.key)}
			<div class="card">
				<h2>{sec.title}</h2>
				{#if (tops[sec.key] ?? []).length}
					<table class="data">
						<tbody>
							{#each tops[sec.key] ?? [] as e, i (e.value)}
								<tr>
									<td class="num muted">{i + 1}</td>
									<td class="mono wrap">{e.value}</td>
									<td class="num mono">{e.count}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{:else}
					<p class="muted">No data in range.</p>
				{/if}
			</div>
		{/each}
	</div>

	{#if latency}
		<div class="card">
			<h2>Latency percentiles</h2>
			<table class="data">
				<tbody>
					<tr><td class="muted">p50</td><td class="num mono">{latency.p50_ms ?? '—'} ms</td></tr>
					<tr><td class="muted">p75</td><td class="num mono">{latency.p75_ms ?? '—'} ms</td></tr>
					<tr><td class="muted">p90</td><td class="num mono">{latency.p90_ms ?? '—'} ms</td></tr>
					<tr><td class="muted">p95</td><td class="num mono">{latency.p95_ms ?? '—'} ms</td></tr>
					<tr><td class="muted">p99</td><td class="num mono">{latency.p99_ms ?? '—'} ms</td></tr>
					<tr><td class="muted">avg</td><td class="num mono">{latency.avg_ms != null ? `${latency.avg_ms.toFixed(1)} ms` : '—'}</td></tr>
					<tr><td class="muted">min</td><td class="num mono">{latency.min_ms ?? '—'} ms</td></tr>
					<tr><td class="muted">max</td><td class="num mono">{latency.max_ms ?? '—'} ms</td></tr>
				</tbody>
			</table>
		</div>
	{/if}

	{#if summary && (Object.keys(summary.requests_by_status ?? {}).length || Object.keys(summary.requests_by_endpoint ?? {}).length)}
		<div class="grid2">
			{#if Object.keys(summary.requests_by_status ?? {}).length}
				<div class="card">
					<h2>Requests by status</h2>
					<table class="data">
						<tbody>
							{#each Object.entries(summary.requests_by_status ?? {}) as [code, n] (code)}
								<tr>
									<td class="mono">{code}</td>
									<td class="num mono">{n}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			{#if Object.keys(summary.requests_by_endpoint ?? {}).length}
				<div class="card">
					<h2>Requests by endpoint</h2>
					<table class="data">
						<tbody>
							{#each Object.entries(summary.requests_by_endpoint ?? {}) as [ep, n] (ep)}
								<tr>
									<td class="mono wrap">{ep}</td>
									<td class="num mono">{n}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</div>
	{/if}

	{#if daily.length}
		<div class="card">
			<h2>Daily aggregates</h2>
			<div class="table-scroll">
				<table class="data">
					<thead>
						<tr><th>Date</th><th>Endpoint</th><th>Status</th><th class="num">Requests</th><th class="num">Errors</th></tr>
					</thead>
					<tbody>
						{#each daily as d (d.id ?? `${d.date}/${d.endpoint}/${d.status_code}`)}
							<tr>
								<td class="mono">{d.date}</td>
								<td class="mono wrap">{d.endpoint ?? '—'}</td>
								<td class="num mono">{d.status_code ?? '—'}</td>
								<td class="num mono">{d.request_count ?? 0}</td>
								<td class="num mono">{d.error_count ?? 0}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</div>

<style>
	.rangebar {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
		margin-bottom: var(--sp-3);
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--r);
		overflow: hidden;
	}
	.seg-btn {
		background: none;
		border: none;
		padding: 5px 14px;
		font-size: 12.5px;
		color: var(--muted);
		cursor: pointer;
		font-family: var(--font);
	}
	.seg-btn.active {
		background: var(--accent-dim);
		color: color-mix(in srgb, var(--accent) 45%, white);
	}
	.range-fields {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.range-fields .input {
		width: auto;
	}
	.range-note {
		font-size: 12px;
	}
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: var(--sp-3);
		margin-bottom: var(--sp-3);
	}
	.stat .k {
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
		font-weight: 600;
		margin-bottom: var(--sp-1);
	}
	.stat .v {
		font-size: 17px;
		font-weight: 650;
	}
	.sub {
		font-size: 12px;
		font-weight: 400;
	}
	.grid2 {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: var(--sp-3);
		margin-bottom: var(--sp-3);
	}
	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}
	.plot {
		display: flex;
		align-items: flex-start;
		margin-top: var(--sp-3);
	}
	.yaxis {
		position: relative;
		width: 42px;
		height: 150px; /* bar area = chart height (180) minus the 30px label band */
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
	}
	.bar {
		width: 100%;
		background: var(--accent);
		opacity: 0.85;
		border-radius: 2px 2px 0 0;
		min-height: 1px;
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
	.wrap {
		word-break: break-all;
	}
	.table-scroll {
		overflow-x: auto;
	}
</style>
