<script lang="ts">
	import { onMount } from 'svelte';
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import { authHeaders } from '$lib/api/auth.svelte';
	import { config } from '$lib/config.svelte';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import { fmtDateTime } from '$lib/format';
	import TimeSeriesChart from './TimeSeriesChart.svelte';
	import Donut from './Donut.svelte';
	import { donutColor } from './donut-colors';
	import type { StatsSummary, StatsTopEntry, StatsTimeSeriesPoint, StatsLatency, StatsDaily, StatsRetention } from '$lib/api/types';

	const HOUR = 3_600_000;

	interface SummaryResponse {
		from: string;
		to: string;
		summary: StatsSummary;
	}
	interface TopResponse {
		from?: string;
		to?: string;
		endpoints?: StatsTopEntry[];
		clients?: StatsTopEntry[];
		countries?: StatsTopEntry[];
		user_agents?: StatsTopEntry[];
		params?: StatsTopEntry[];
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

	type RangeKey = '1h' | '24h' | '7d' | '30d' | '90d' | 'custom';
	type IntervalKey = 'minute' | 'hour' | 'day' | 'week';

	let range = $state<RangeKey>('24h');
	let fromInput = $state('');
	let toInput = $state('');
	let interval = $state<IntervalKey>('hour');
	// Number of full spans the window is stepped back from now (arrow paging).
	let windowBack = $state(0);
	// Snap windows to period boundaries: 24h → since midnight, 7d/30d/90d →
	// full calendar days, 1h → since the full hour.
	let aligned = $state(false);

	let loading = $state(false);
	let refreshing = $state(false);
	let error = $state<ApiError | null>(null);
	let statsDisabled = $state(false);
	let summary = $state<StatsSummary | null>(null);
	let rangeText = $state('');
	let tops = $state<Record<string, StatsTopEntry[]>>({});
	let timeseries = $state<StatsTimeSeriesPoint[]>([]);
	let latency = $state<StatsLatency | null>(null);
	let daily = $state<StatsDaily[]>([]);
	// Stats retention as reported by the backend (unknown backends → null).
	let retention = $state<StatsRetention | null>(null);

	// Per-endpoint drill-down.
	let selectedEndpoint = $state<string | null>(null);
	let endpointTimeseries = $state<StatsTimeSeriesPoint[]>([]);
	let endpointLatency = $state<StatsLatency | null>(null);
	let endpointParams = $state<StatsTopEntry[]>([]);
	let endpointLoading = $state(false);

	// Daily-rollup expander.
	let expandedDate = $state<string | null>(null);
	// Top-endpoints card: whether it shows every endpoint instead of the top-N.
	let endpointsExpanded = $state(false);

	// Client-side filters (apply to the daily-granularity views).
	let statusFilter = $state('');
	let uaFilter = $state('');
	let ipFilter = $state('');
	let paramKey = $state('');
	let paramValue = $state('');
	function clearFilters(): void {
		statusFilter = '';
		uaFilter = '';
		ipFilter = '';
		paramKey = '';
		paramValue = '';
	}

	function toIso(v: string): string {
		return v ? new Date(v).toISOString() : '';
	}

	function spanFor(r: RangeKey): number {
		return r === '90d' ? 90 * 24 * HOUR :
			r === '30d' ? 30 * 24 * HOUR :
			r === '7d' ? 7 * 24 * HOUR :
			r === '1h' ? HOUR : 24 * HOUR;
	}

	function localDayStart(t: number): number {
		const d = new Date(t);
		d.setHours(0, 0, 0, 0);
		return d.getTime();
	}

	function query(): { from: string; to: string } {
		if (range === 'custom') return { from: toIso(fromInput), to: toIso(toInput) };
		const span = spanFor(range);
		const end = Date.now() - windowBack * span;
		if (aligned) {
			// Snap to the user's local period boundaries: 24h → since midnight,
			// 7d/30d/90d → full calendar days, 1h → since the full hour. Paged
			// windows are complete periods; only the live window ends at `now`.
			if (range === '1h') {
				const from = Math.floor(end / HOUR) * HOUR;
				return { from: new Date(from).toISOString(), to: new Date(windowBack === 0 ? end : from + HOUR).toISOString() };
			}
			const from = localDayStart(end - span + 24 * HOUR);
			return { from: new Date(from).toISOString(), to: new Date(windowBack === 0 ? end : from + span).toISOString() };
		}
		return { from: new Date(end - span).toISOString(), to: new Date(end).toISOString() };
	}

	let inflight = false;
	async function load(): Promise<void> {
		if (inflight) return;
		inflight = true;
		const hadData = summary !== null || timeseries.length > 0 || daily.length > 0;
		loading = true;
		refreshing = hadData; // dim stale data during background refresh instead of flashing
		error = null;
		if (selectedEndpoint) endpointLoading = true;
		const q = query();
		const tsQ = { ...q, interval };
		try {
			const [sum, end, cli, cou, ua, params, ts, lat, day] = await Promise.all([
				apiFetch<SummaryResponse>('GET', '/stats/summary', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/endpoints', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/clients', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/countries', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/user-agents', { query: q }),
				apiFetch<TopResponse>('GET', '/stats/top/params', { query: q }),
				apiFetch<TimeseriesResponse>('GET', '/stats/timeseries', { query: tsQ }),
				apiFetch<LatencyResponse>('GET', '/stats/latency', { query: q }),
				apiFetch<DailyResponse>('GET', '/stats/daily', { query: q })
			]);
			summary = sum.summary ?? null;
			rangeText = sum.from && sum.to ? `${fmtDateTime(sum.from)} → ${fmtDateTime(sum.to)}` : '';
			tops = {
				endpoints: end.endpoints ?? [],
				params: params.params ?? [],
				clients: cli.clients ?? [],
				countries: cou.countries ?? [],
				'user-agents': ua.user_agents ?? []
			};
			timeseries = ts.timeseries ?? [];
			latency = lat.latency ?? null;
			daily = day.daily ?? [];

			// Retention is optional (older backends 404); its absence only
			// weakens the filter-scope note, so never fail the whole load.
			try {
				retention = (await apiFetch<StatsRetention>('GET', '/stats/retention', { query: q })) ?? null;
			} catch {
				retention = null;
			}

			if (selectedEndpoint) {
				endpointLoading = true;
				try {
					const eq = { ...q, endpoint: selectedEndpoint };
					const [ets, elat, epar] = await Promise.all([
						apiFetch<TimeseriesResponse>('GET', '/stats/timeseries', { query: { ...eq, interval } }),
						apiFetch<LatencyResponse>('GET', '/stats/latency', { query: eq }),
						apiFetch<TopResponse>('GET', '/stats/top/params', { query: eq })
					]);
					endpointTimeseries = ets.timeseries ?? [];
					endpointLatency = elat.latency ?? null;
					endpointParams = epar.params ?? [];
				} finally {
					endpointLoading = false;
				}
			}
		} catch (e) {
			const apiErr = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
			error = apiErr;
			// A 404 from the stats endpoints means stats collection is disabled.
			statsDisabled = apiErr.status === 404;
		} finally {
			loading = false;
			refreshing = false;
			endpointLoading = false;
			inflight = false;
		}
	}

	function setRange(r: RangeKey): void {
		range = r;
		windowBack = 0;
		// minute is only meaningful inside a 1h window; leave the explicit
		// interval alone otherwise.
		if (r === '1h' && interval !== 'minute') interval = 'minute';
		else if (r !== '1h' && interval === 'minute') interval = 'hour';
		load();
	}

	/** Step the window back (1) or forward (-1) by one full span, clamped to now. */
	function shiftWindow(delta: number): void {
		const span = spanFor(range);
		const maxBack = Math.floor((365 * 24 * HOUR) / span);
		const next = Math.min(Math.max(windowBack + delta, 0), maxBack);
		if (next === windowBack) return;
		windowBack = next;
		load();
	}

	function toggleAligned(): void {
		aligned = !aligned;
		load();
	}

	function setIntervalKey(iv: IntervalKey): void {
		interval = iv;
		load();
	}

	async function exportFile(format: 'csv' | 'json'): Promise<void> {
		const q = query();
		const params = new URLSearchParams();
		if (q.from) params.set('from', q.from);
		if (q.to) params.set('to', q.to);
		params.set('format', format);
		try {
			const res = await fetch(`${config().value.admin.apiBase}/stats/export?${params}`, { headers: authHeaders() });
			if (!res.ok) throw new Error(`export failed (HTTP ${res.status})`);
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `fresnel-stats-${new Date(q.from).toISOString().slice(0, 19)}.${format}`;
			a.click();
			URL.revokeObjectURL(url);
		} catch (e) {
			error = e instanceof Error ? new ApiError(0, { error: 'error', error_description: e.message }) : error;
		}
	}

	// Initial load + 60s auto-refresh (polling) while the page is mounted.
	onMount(() => {
		load();
		const t = setInterval(() => { load(); }, 60_000);
		return () => clearInterval(t);
	});

	// ---- daily rollup (one row per completed date, expandable to endpoint/status) ----
	interface DailyTotal {
		date: string;
		requests: number;
		errors: number;
		topEndpoint: string;
		rows: StatsDaily[];
	}
	function rollUpDaily(rows: StatsDaily[]): DailyTotal[] {
		const by = new Map<string, DailyTotal>();
		for (const r of rows) {
			const date = r.date ?? '';
			let e = by.get(date);
			if (!e) {
				e = { date, requests: 0, errors: 0, topEndpoint: '', rows: [] };
				by.set(date, e);
			}
			const req = r.request_count ?? 0;
			e.requests += req;
			e.errors += r.error_count ?? 0;
			if (req > (e.rows[0]?.request_count ?? 0)) e.topEndpoint = r.endpoint ?? '';
			e.rows.push(r);
		}
		return [...by.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
	}
	// ---------- client-side filters ----------
	// The stats API has no per-request dimensions, so filters are applied
	// here to the daily rows (which carry status, endpoint and per-row top
	// user agents / client IPs / query parameters).
	const hasFilters = $derived(!!(statusFilter || uaFilter || ipFilter || paramKey));
	const filteredDaily = $derived(
		daily.filter((r) => {
			if (statusFilter && String(r.status_code) !== statusFilter) return false;
			if (uaFilter && !(r.top_user_agents ?? []).some((t) => t.value === uaFilter)) return false;
			if (ipFilter && !(r.top_client_ips ?? []).some((t) => t.value === ipFilter)) return false;
			if (paramKey) {
				const hay = (r.top_params ?? []).map((t) => t.value ?? '');
				if (!hay.some((v) => v.startsWith(paramKey + '=') && (!paramValue || v.includes(paramValue)))) return false;
			}
			return true;
		})
	);
	/** Aggregate a row-level dimension list (top_user_agents, top_client_ips, …) across the filtered rows. */
	function tallyRows(key: keyof StatsDaily): StatsTopEntry[] {
		const m = new Map<string, number>();
		for (const r of filteredDaily) {
			for (const t of (r[key] as StatsTopEntry[] | undefined) ?? []) {
				m.set(t.value ?? '', (m.get(t.value ?? '') ?? 0) + (t.count ?? 0));
			}
		}
		return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
	}
	const paramsFiltered = $derived(tallyRows('top_params'));
	const clientsFiltered = $derived(tallyRows('top_client_ips'));
	const countriesFiltered = $derived(tallyRows('top_countries'));
	const uasFiltered = $derived(tallyRows('top_user_agents'));

	const dailyTotals = $derived(rollUpDaily(filteredDaily));

	// ---- per-endpoint derived values (drill-down) ----
	const epRows = $derived(selectedEndpoint ? filteredDaily.filter((r) => r.endpoint === selectedEndpoint) : []);
	const epTotal = $derived(epRows.reduce((a, r) => a + (r.request_count ?? 0), 0));
	const epErrors = $derived(epRows.reduce((a, r) => a + (r.error_count ?? 0), 0));
	const epRate = $derived(epTotal > 0 ? epErrors / epTotal : 0);
	const epByStatus = $derived(
		Object.entries(
			epRows.reduce<Record<string, number>>((acc, r) => {
				const k = String(r.status_code ?? '');
				acc[k] = (acc[k] ?? 0) + (r.request_count ?? 0);
				return acc;
			}, {})
		).sort((a, b) => Number(a[0]) - Number(b[0]))
	);

	// ---- status tiers + top-list helpers ----
	function statusTier(code: string): string {
		if (code.startsWith('2')) return 's2xx';
		if (code.startsWith('3')) return 's3xx';
		if (code.startsWith('4')) return 's4xx';
		return 's5xx';
	}
	function statusEntries(map: Record<string, number> | undefined): [string, number][] {
		return Object.entries(map ?? {}).sort((a, b) => Number(a[0]) - Number(b[0]));
	}
	function listTotal(list: StatsTopEntry[] | undefined): number {
		return (list ?? []).reduce((a, e) => a + (e.count ?? 0), 0);
	}
	function sharePct(e: StatsTopEntry, total: number): number {
		return total > 0 ? Math.round(((e.count ?? 0) / total) * 100) : 0;
	}

	// Rollup totals shared by the top-endpoints and status cards.
	const endpointsTotal = $derived(listTotal(tops.endpoints));
	// Status breakdown: the summary map when unfiltered (includes the current
	// day), the filtered daily rows otherwise.
	const filteredStatus = $derived(
		Object.entries(
			filteredDaily.reduce<Record<string, number>>((m, r) => {
				const k = String(r.status_code ?? '');
				m[k] = (m[k] ?? 0) + (r.request_count ?? 0);
				return m;
			}, {})
		).sort((a, b) => Number(a[0]) - Number(b[0]))
	);
	const se = $derived(hasFilters ? filteredStatus : statusEntries(summary?.requests_by_status));
	const statusTotal = $derived(se.reduce((acc, [, n]) => acc + n, 0));
	// All endpoints from the summary map (sorted), backing the expand-all view
	// that merges with the top-N list.
	const allEndpoints = $derived(
		Object.entries(summary?.requests_by_endpoint ?? {})
			.map(([value, count]) => ({ value, count }))
			.sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
	);
	const allEndpointsTotal = $derived(listTotal(allEndpoints));
	// Filtered endpoints: daily rows grouped by endpoint (only meaningful with
	// a filter active; otherwise the server-provided top-N is richer).
	const filteredEndpoints = $derived(
		Object.entries(
			filteredDaily.reduce<Record<string, number>>((m, r) => {
				const ep = r.endpoint ?? '';
				m[ep] = (m[ep] ?? 0) + (r.request_count ?? 0);
				return m;
			}, {})
		)
			.map(([value, count]) => ({ value, count }))
			.sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
	);
	const filteredEndpointsTotal = $derived(listTotal(filteredEndpoints));
	const visibleEndpoints = $derived(
		hasFilters ? filteredEndpoints : endpointsExpanded ? allEndpoints : (tops.endpoints ?? [])
	);
	const visibleEndpointsTotal = $derived(
		hasFilters ? filteredEndpointsTotal : endpointsExpanded ? allEndpointsTotal : endpointsTotal
	);

	// Filter control option lists.
	const statusOptions = $derived(
		[
			...new Set([
				...Object.keys(summary?.requests_by_status ?? {}),
				...filteredDaily.map((r) => String(r.status_code)).filter((v): v is string => !!v)
			])
		].sort()
	);
	const uaOptions = $derived((tops['user-agents'] ?? []).map((t) => t.value).filter((v): v is string => !!v));
	const ipOptions = $derived((tops['clients'] ?? []).map((t) => t.value).filter((v): v is string => !!v));
	const paramKeyOptions = $derived(
		[...new Set((tops.params ?? []).map((t) => (t.value ?? '').split('=')[0]).filter(Boolean))]
	);

	// Retention-aware filter scope:
	//  - inside detailed-log window  → per-request logs (filterable exactly)
	//  - detailed..aggregated window → daily rollups only (approximate match)
	//  - beyond aggregated window    → purged entirely (no data)
	const detailedDays = $derived(retention?.detailed_days ?? null);
	const aggregatedDays = $derived(retention?.aggregated_days ?? null);
	const rangeFromMs = $derived(new Date(query().from).getTime());
	const beyondDetailed = $derived(
		detailedDays !== null && Number.isFinite(rangeFromMs) && rangeFromMs < Date.now() - detailedDays * 24 * HOUR
	);
	const beyondAggregated = $derived(
		aggregatedDays !== null && Number.isFinite(rangeFromMs) && rangeFromMs < Date.now() - aggregatedDays * 24 * HOUR
	);
	const latencyPairs = $derived<[string, number | undefined][]>(
		latency
			? [
					['p50', latency.p50_ms], ['p75', latency.p75_ms], ['p90', latency.p90_ms],
					['p95', latency.p95_ms], ['p99', latency.p99_ms], ['avg', latency.avg_ms],
					['min', latency.min_ms], ['max', latency.max_ms]
				]
			: []
	);
</script>

<div class="page">
	{#snippet topCard(title: string, items: StatsTopEntry[])}
		<div class="card">
			<h2>{title}</h2>
			{#if items.length}
				{@const total = listTotal(items)}
				<div class="topflex">
					<div class="topflex-main">
						<table class="data">
							<tbody>
								{#each items as e, i (e.value)}
									<tr>
										<td class="mono wrap"><i class="dot rowdot" style:background={donutColor(i)}></i>{e.value}</td>
										<td class="num mono">{e.count}</td>
										<td class="num muted">{sharePct(e, total)}%</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<Donut items={items} />
				</div>
			{:else}
				<p class="muted">No data in range.</p>
			{/if}
		</div>
	{/snippet}

	<div class="page-header">
		<h1>Stats</h1>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={() => exportFile('csv')} disabled={loading}>Export CSV</button>
			<button class="btn btn-sm" onclick={() => exportFile('json')} disabled={loading}>Export JSON</button>
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
		</div>
	</div>

	{#if !statsDisabled}
		<ApiErrorBanner {error} onDismiss={() => (error = null)} />
	{/if}

	{#if statsDisabled}
		<div class="card">
			<h2>Statistics not enabled</h2>
			<p class="muted">
				Traffic metrics are not available on this instance. Add
				<code class="mono">stats: enabled: true</code> to the instance's config
				(<code class="mono">lighthouse/config.yaml</code>) and restart to enable them.
			</p>
		</div>
	{:else}
		<div class="rangebar">
			<div class="seg">
				{#if range !== 'custom'}
					<button class="seg-btn" aria-label="Earlier" title="Step back by one {range} window" onclick={() => shiftWindow(1)}>‹</button>
				{/if}
				{#each ['1h', '24h', '7d', '30d', '90d'] as r (r)}
					<button class="seg-btn" class:active={range === r} onclick={() => setRange(r as RangeKey)}>{r}</button>
				{/each}
				<button class="seg-btn" class:active={range === 'custom'} onclick={() => (range = 'custom')}>custom</button>
				{#if range !== 'custom'}
					<button
						class="seg-btn"
						aria-label="Later"
						title="Step forward by one {range} window"
						disabled={windowBack === 0}
						onclick={() => shiftWindow(-1)}
					>›</button>
				{/if}
			</div>
			{#if range !== 'custom'}
				<button
					class="seg-btn aligned"
					class:active={aligned}
					title="Snap the window to period boundaries: 24h → since midnight, 7d/30d/90d → full days, 1h → since the full hour"
					onclick={toggleAligned}
				>aligned</button>
			{/if}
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

		<div class="filterbar" role="group" aria-label="Filters">
			<label class="filter-field">
				<span class="filter-label">Status</span>
				<select class="select" bind:value={statusFilter} aria-label="Filter by status">
					<option value="">All</option>
					{#each statusOptions as s (s)}<option value={s}>{s}</option>{/each}
				</select>
			</label>
			<label class="filter-field">
				<span class="filter-label">User agent</span>
				<select class="select" bind:value={uaFilter} aria-label="Filter by user agent">
					<option value="">All</option>
					{#each uaOptions as v (v)}<option value={v}>{v}</option>{/each}
				</select>
			</label>
			<label class="filter-field">
				<span class="filter-label">Client IP</span>
				<select class="select" bind:value={ipFilter} aria-label="Filter by client IP">
					<option value="">All</option>
					{#each ipOptions as v (v)}<option value={v}>{v}</option>{/each}
				</select>
			</label>
			<label class="filter-field">
				<span class="filter-label">Query parameter</span>
				<span class="filter-kv">
					<input class="input" list="param-keys" placeholder="key, e.g. trust_anchor" bind:value={paramKey} aria-label="Query parameter key" />
					<input class="input" placeholder="value" bind:value={paramValue} aria-label="Query parameter value" />
				</span>
				<datalist id="param-keys">
					{#each paramKeyOptions as k (k)}<option value={k}></option>{/each}
				</datalist>
			</label>
			{#if hasFilters}
				<button class="btn btn-sm" onclick={clearFilters}>Clear filters</button>
			{/if}
		</div>
		{#if hasFilters || beyondAggregated}
			<p class="muted filter-note">
				{#if hasFilters}
					Status and endpoint filters match exactly; user agent, IP, and query-parameter
					filters match days whose recorded top entries contain the value — approximate day granularity.
					{#if detailedDays}
						{#if beyondDetailed}
							This range extends beyond the detailed-log window (last {detailedDays} days), so the older part can only match via daily aggregates — no exact filtering there.
						{:else}
							The detailed-log window ({detailedDays} days) covers this range fully; exact per-request filtering will apply once supported server-side.
						{/if}
					{:else}
						Exact per-request filtering requires server-side support (this backend does not report retention).
					{/if}
				{/if}
				{#if aggregatedDays && beyondAggregated}
					This range extends beyond the daily-aggregate window (last {aggregatedDays} days); data older than that is purged entirely and absent from results.
				{/if}
			</p>
		{/if}

		{#if selectedEndpoint}
			<!-- per-endpoint drill-down -->
			<div class="drill">
				<button class="btn btn-sm" onclick={() => (selectedEndpoint = null)}>← All endpoints</button>
				<div class="drill-title">
					<h2 class="mono wrap">{selectedEndpoint}</h2>
					<p class="muted">Traffic for this endpoint only — daily data covers completed calendar days.</p>
				</div>

				<div class="cards">
					<div class="card stat">
						<div class="k">Requests</div>
						<div class="v mono">{epTotal}</div>
					</div>
					<div class="card stat">
						<div class="k">Error rate</div>
						<div class="v mono">
							{(epRate * 100).toFixed(1)}%
							{#if epErrors}<span class="muted sub">({epErrors} errors)</span>{/if}
						</div>
					</div>
					<div class="card stat">
						<div class="k">Avg / p95 latency</div>
						<div class="v mono">
							{#if endpointLatency}
								{endpointLatency.avg_ms != null ? `${endpointLatency.avg_ms.toFixed(1)} ms` : '—'}
								<span class="muted sub">p95: {endpointLatency.p95_ms ?? '—'} ms</span>
							{:else}—{/if}
						</div>
					</div>
					<div class="card stat">
						<div class="k">p99 latency</div>
						<div class="v mono">
							{#if endpointLatency}
								{endpointLatency.p99_ms ?? '—'} ms
								{#if endpointLatency.max_ms != null}<span class="muted sub">max: {endpointLatency.max_ms} ms</span>{/if}
							{:else}—{/if}
						</div>
					</div>
				</div>

				<div class="card" class:stale={endpointLoading}>
					<div class="card-head"><h2>Requests over time</h2></div>
					{#if endpointLoading && endpointTimeseries.length === 0}
						<p class="muted"><span class="spinner"></span> Loading…</p>
					{:else if endpointTimeseries.length > 0}
						<TimeSeriesChart points={endpointTimeseries} interval={interval} />
					{:else}
						<p class="muted">No requests in range.</p>
					{/if}
				</div>

				<div class="card">
					<h2>Requests by status</h2>
					{#if epByStatus.length > 0}
						<div class="stack" role="img" aria-label="Requests by status">
							{#each epByStatus as [code, n] (code)}
								<div
									class="stack-seg {statusTier(code)}"
									style:width={`${(n / epTotal) * 100}%`}
									title={`HTTP ${code}: ${n}`}
								></div>
							{/each}
						</div>
						<div class="legend">
							{#each epByStatus as [code, n] (code)}
								<span class="legend-item">
									<span class="dot {statusTier(code)}"></span>
									<span class="mono">HTTP {code}</span>
									<span class="num muted">{n} · {epTotal > 0 ? ((n / epTotal) * 100).toFixed(0) : 0}%</span>
								</span>
							{/each}
						</div>
					{:else}
						<p class="muted">No data in range.</p>
					{/if}
				</div>

				<div class="card">
					<h2>Top query parameters</h2>
					{#if endpointParams.length}
						<table class="data">
							<tbody>
								{#each endpointParams as e (e.value)}
									<tr>
										<td class="mono wrap">{e.value}</td>
										<td class="num mono">{e.count}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{:else}
						<p class="muted">No query parameter data for this endpoint in this period.</p>
					{/if}
				</div>
			</div>
		{:else}
			<!-- overview -->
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
				<div class="card" class:stale={refreshing}>
					<div class="card-head">
						<h2>Requests over time</h2>
						<div class="seg">
							{#each ['minute', 'hour', 'day', 'week'] as iv (iv)}
								<button class="seg-btn" class:active={interval === iv} onclick={() => setIntervalKey(iv as IntervalKey)}>{iv}</button>
							{/each}
						</div>
					</div>
					<TimeSeriesChart points={timeseries} interval={interval} />
				</div>
			{/if}

			{#if se.length}
				<div class="card">
					<h2>Requests by status</h2>
					{#if statusTotal > 0}
						<div class="stack" role="img" aria-label="Requests by status">
							{#each se as [code, n] (code)}
								<div
									class="stack-seg {statusTier(code)}"
									style:width={`${(n / statusTotal) * 100}%`}
									title={`HTTP ${code}: ${n}`}
								></div>
							{/each}
						</div>
						<div class="legend">
							{#each se as [code, n] (code)}
								<span class="legend-item">
									<span class="dot {statusTier(code)}"></span>
									<span class="mono">HTTP {code}</span>
									<span class="num muted">{n} · {((n / statusTotal) * 100).toFixed(0)}%</span>
								</span>
							{/each}
						</div>
					{:else}
						<p class="muted">No data in range.</p>
					{/if}
				</div>
			{/if}

			{#if latency}
				<div class="card">
					<h2>Latency percentiles</h2>
					<div class="latchips">
						{#each latencyPairs as [k, v] (k)}
							<span class="latchip">
								<span class="lat-k">{k}</span>
								<span class="lat-v mono">{v == null ? '—' : `${Number.isInteger(v) ? v : v.toFixed(1)} ms`}</span>
							</span>
						{/each}
					</div>
				</div>
			{/if}

			{#if visibleEndpoints.length}
				<div class="card">
					<div class="card-head">
						<h2>Top endpoints</h2>
						{#if !hasFilters && allEndpoints.length > (tops.endpoints ?? []).length}
							<button class="btn btn-sm" onclick={() => (endpointsExpanded = !endpointsExpanded)}>
								{endpointsExpanded ? 'Show top 10' : `Show all (${allEndpoints.length})`}
							</button>
						{/if}
					</div>
					<div class="topflex">
						<div class="topflex-main">
							<p class="hint">Click a row for that endpoint's detail view.</p>
							<table class="data">
								<tbody>
									{#each visibleEndpoints as e, i (e.value)}
										<tr
											class="row-link"
											tabindex="0"
											role="button"
											onclick={() => { selectedEndpoint = e.value ?? null; load(); }}
											onkeydown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectedEndpoint = e.value ?? null; load(); } }}
										>
											<td class="mono wrap"><i class="dot rowdot" style:background={donutColor(i)}></i>{e.value}</td>
											<td class="num mono">{e.count}</td>
											<td class="num muted">{sharePct(e, visibleEndpointsTotal)}%</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
						<Donut items={visibleEndpoints} />
					</div>
				</div>
			{/if}

			{@render topCard('Top query parameters', hasFilters ? paramsFiltered : (tops.params ?? []))}

			<div class="topgrid">
				{@render topCard('Top client IPs', hasFilters ? clientsFiltered : (tops.clients ?? []))}
				{@render topCard('Top countries', hasFilters ? countriesFiltered : (tops.countries ?? []))}
				{@render topCard('Top user agents', hasFilters ? uasFiltered : (tops['user-agents'] ?? []))}
			</div>

			{#if dailyTotals.length}
				<div class="card">
					<h2>Daily breakdown</h2>
					<div class="table-scroll">
						<table class="data">
							<thead>
								<tr><th>Date</th><th class="num">Requests</th><th class="num">Errors</th><th>Top endpoint</th></tr>
							</thead>
							<tbody>
								{#each dailyTotals as d (d.date)}
									{@const open = expandedDate === d.date}
									<tr
										class="row-link"
										tabindex="0"
										role="button"
										aria-expanded={open}
										onclick={() => (expandedDate = open ? null : (d.date ?? null))}
										onkeydown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); expandedDate = open ? null : (d.date ?? null); } }}
									>
										<td class="mono"><span class="caret" class:open={open}>▸</span>{d.date}</td>
										<td class="num mono">{d.requests}</td>
										<td class="num mono"><span class={d.errors > 0 ? 'err-txt' : 'muted'}>{d.errors}</span></td>
										<td class="mono wrap">{d.topEndpoint || '—'}</td>
									</tr>
									{#if open}
										<tr class="p0">
											<td colspan="4" class="p0">
												<table class="data sub-table">
													<thead>
														<tr><th>Endpoint</th><th>Status</th><th class="num">Requests</th><th class="num">Errors</th><th class="num">Avg latency</th></tr>
													</thead>
													<tbody>
														{#each [...d.rows].sort((a, b) => (b.request_count ?? 0) - (a.request_count ?? 0)) as r (`${r.endpoint}/${r.status_code}`)}
															<tr>
																<td class="mono wrap">{r.endpoint}</td>
																<td class="mono"><span class={r.error_count ? 'err-txt' : 'muted'}>{r.status_code}</span></td>
																<td class="num mono">{r.request_count ?? 0}</td>
																<td class="num mono">{r.error_count ?? 0}</td>
																<td class="num mono">{r.duration_avg_ms != null ? `${r.duration_avg_ms} ms` : '—'}</td>
															</tr>
														{/each}
													</tbody>
												</table>
											</td>
										</tr>
									{/if}
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			{/if}
		{/if}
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
	.seg-btn:disabled {
		opacity: 0.35;
		cursor: default;
	}
	/* the aligned toggle sits outside the segmented group, so it needs its own frame */
	.seg-btn.aligned {
		border: 1px solid var(--border);
		border-radius: var(--r);
	}
	.seg-btn.aligned.active {
		border-color: color-mix(in srgb, var(--accent) 55%, transparent);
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

	/* client-side filter bar */
	.filterbar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--sp-2) var(--sp-3);
		margin-bottom: var(--sp-2);
	}
	.filter-field {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.filter-label {
		font-size: 10.5px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.filter-kv {
		display: inline-flex;
		gap: var(--sp-2);
	}
	.filterbar .input,
	.filterbar .select {
		width: auto;
		max-width: 220px;
	}
	.filter-note {
		font-size: 12px;
		margin: 0 0 var(--sp-3);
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

	/* one row of the small top lists: client IPs / countries / user agents */
	.topgrid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		align-items: start;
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

	/* background refresh keeps old data on screen, dimmed instead of flashing */
	.stale {
		opacity: 0.5;
		transition: opacity 150ms;
	}

	/* clickable rows */
	.row-link {
		cursor: pointer;
	}
	.row-link:hover td {
		background: color-mix(in srgb, var(--accent) 8%, transparent);
	}
	.row-link:focus-visible td {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.caret {
		display: inline-block;
		width: 12px;
		transition: transform 120ms;
	}
	.caret.open {
		transform: rotate(90deg);
	}
	.err-txt {
		color: var(--error);
	}
	.p0 {
		padding: 0 !important;
	}
	.hint {
		font-size: 12px;
		color: var(--muted);
		margin: 0 0 var(--sp-2);
	}

	/* top-list layout: table + donut side by side */
	.topflex {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-4);
	}
	.topflex-main {
		flex: 1;
		min-width: 0;
		overflow: hidden; /* long values (e.g. query params) wrap instead of spilling into the donut */
	}
	.topflex-main table {
		width: 100%;
	}
	.rowdot {
		margin-right: 7px;
		vertical-align: middle;
	}

	/* compact latency percentiles */
	.latchips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.latchip {
		flex: 1;
		min-width: 90px;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: 6px 10px;
	}
	.lat-k {
		display: block;
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
		margin-bottom: 2px;
	}
	.lat-v {
		font-size: 14px;
		font-weight: 600;
	}

	/* stacked status bar + legend */
	.stack {
		display: flex;
		align-items: stretch;
		height: 14px;
		border-radius: 7px;
		overflow: hidden;
		gap: 2px;
		margin: var(--sp-2) 0 var(--sp-3);
	}
	.stack-seg {
		height: 100%;
		min-width: 2px;
	}
	.s2xx { background: var(--success); }
	.s3xx { background: var(--accent); }
	.s4xx { background: var(--warning); }
	.s5xx { background: var(--error); }
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
	}
	.legend-item {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
	}
	.legend-item .num {
		color: var(--muted);
	}
	.dot {
		display: inline-block;
		width: 9px;
		height: 9px;
		border-radius: 2px;
	}

	/* drill-down */
	.drill-title {
		margin: var(--sp-3) 0;
	}
	.drill-title h2 {
		margin: 0 0 var(--sp-1);
	}
	.drill-title p {
		margin: 0;
		font-size: 13px;
	}

	.sub-table thead th {
		background: var(--surface-2);
	}
</style>
