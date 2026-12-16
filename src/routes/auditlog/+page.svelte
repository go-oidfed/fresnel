<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import type { AuditLog, AuditLogEntry } from '#lib/api/types.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import DataTable from '#lib/components/DataTable.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import JsonDiff from '#lib/components/JsonDiff.svelte';
	import { AUTH_METHODS, OUTCOMES } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	let since = $state('');
	let until = $state('');
	let type = $state('');
	let entityId = $state('');
	let resourceType = $state('');
	let resourceId = $state('');
	let actor = $state('');
	let authMethod = $state('');
	let outcome = $state('');
	let limit = $state(50);
	let offset = $state(0);

	let types = $derived(
		type
			.split(',')
			.map((t) => t.trim())
			.filter(Boolean)
	);

	let log = $state<AuditLog | null>(null);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let expanded = $state<number | null>(null);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			log = await apiFetch<AuditLog>('GET', '/auditlog', {
				query: {
					since: since ? Math.floor(new Date(since).getTime() / 1000) : undefined,
					until: until ? Math.floor(new Date(until).getTime() / 1000) : undefined,
					type: types.length ? types : undefined,
					entity_id: entityId.trim() || undefined,
					resource_type: resourceType.trim() || undefined,
					resource_id: resourceId.trim() || undefined,
					actor: actor.trim() || undefined,
					auth_method: authMethod || undefined,
					outcome: outcome || undefined,
					limit,
					offset
				}
			});
			expanded = null;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function apply(): Promise<void> {
		offset = 0;
		await load();
	}
	function goPage(o: number): void {
		offset = o;
		load();
	}
	function fmtTs(ts: number): string {
		const d = new Date(ts * 1000);
		if (Number.isNaN(d.getTime())) return String(ts);
		const pad = (n: number) => String(n).padStart(2, '0');
		// Local time (matches fmtDateTime elsewhere in the UI).
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
	}

	onMount(() => {
		load();
	});
</script>

<div class="page">
	<div class="page-header">
		<h1>Audit Log</h1>
		<p class="muted page-desc">Review admin API activity — who did what, when — and filter by type, resource, or time window.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={apply} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Apply filters
			</button>
			<button
				class="btn btn-ghost btn-sm"
				onclick={() => {
					since = until = type = entityId = resourceType = resourceId = actor = authMethod = outcome = '';
					limit = 50;
					apply();
				}}
			>
				Reset
			</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="card-tight filters">
		<label class="field">
			Since (UTC)
			<input class="input" type="datetime-local" bind:value={since} onchange={apply} />
		</label>
		<label class="field">
			Until (UTC)
			<input class="input" type="datetime-local" bind:value={until} onchange={apply} />
		</label>
		<label class="field">
			Event Type
			<input class="input mono" placeholder="created, subordinate_status_replaced" bind:value={type} onchange={apply} />
		</label>
		<label class="field">
			Entity ID
			<input class="input mono" bind:value={entityId} onchange={apply} />
		</label>
		<label class="field">
			Resource type
			<input class="input" placeholder="subordinate, trust_anchor, key …" bind:value={resourceType} onchange={apply} />
		</label>
		<label class="field">
			Resource id
			<input class="input mono" bind:value={resourceId} onchange={apply} />
		</label>
		<label class="field">
			Actor
			<input class="input mono" bind:value={actor} onchange={apply} />
		</label>
		<label class="field">
			Auth method
			<select class="select" bind:value={authMethod} onchange={apply}>
				<option value="">all</option>
				{#each AUTH_METHODS as m (m)}
					<option value={m}>{m}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			Outcome
			<select class="select" bind:value={outcome} onchange={apply}>
				<option value="">all</option>
				{#each OUTCOMES as o (o)}
					<option value={o}>{o}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			Limit
			<input class="input" type="number" min="1" max="10000" bind:value={limit} onchange={apply} />
		</label>
	</div>

	{#if log && log.pagination.total > 0}
		<Pagination total={log.pagination.total} {limit} {offset} onPage={goPage} />
	{/if}

	<DataTable
		rows={log?.events ?? []}
		rowKey="id"
		empty="No log entries match the filters."
		columns={[
			{ key: 'timestamp', label: 'Timestamp' },
			{ key: 'type', label: 'Event Type' },
			{ key: 'resource_type', label: 'Resource' },
			{ key: 'resource_id', label: 'Resource id' },
			{ key: 'entity_id', label: 'Entity ID' },
			{ key: 'actor', label: 'Actor' },
			{ key: 'auth_method', label: 'Auth' },
			{ key: 'outcome', label: 'Outcome' }
		]}
		onRowClick={(r) => (expanded = expanded === (r as AuditLogEntry).id ? null : (r as AuditLogEntry).id)}
	>
		{#snippet cell(c, r)}
			{@const e = r as AuditLogEntry}
			{#if c.key === 'timestamp'}
				<span class="caret" class:open={expanded === e.id}>▸</span>
				<span class="mono">{fmtTs(Number(e.timestamp))}</span>
			{:else if c.key === 'type'}
				<span class="mono">{e.type}</span>
			{:else if c.key === 'resource_id'}
				<span class="mono">{e.resource_id}</span>
			{:else if c.key === 'entity_id'}
				<span class="mono">{e.entity_id ?? '—'}</span>
			{:else if c.key === 'actor'}
				<span class="mono">{e.actor ?? '—'}</span>
			{:else if c.key === 'auth_method'}
				<StatusBadge status={e.auth_method} />
			{:else if c.key === 'outcome'}
				<StatusBadge status={e.outcome} />
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
		{#snippet detail(r)}
			{@const e = r as AuditLogEntry}
			{#if expanded === e.id}
				<div class="detail">
					<dl class="dl">
						<dt>HTTP</dt>
						<dd class="kv-value">{e.http_method ?? '—'} {e.http_path ?? ''}</dd>
						<dt>Request id</dt>
						<dd class="kv-value">{e.request_id ?? '—'}</dd>
						<dt>Entity ID</dt>
						<dd class="kv-value">{e.entity_id ?? '—'}</dd>
						<dt>Message</dt>
						<dd>{e.message ?? '—'}</dd>
					</dl>
					{#if e.data_before !== undefined || e.data_after !== undefined}
						<h3>Diff</h3>
						<JsonDiff before={e.data_before} after={e.data_after} />
					{/if}
				</div>
			{/if}
		{/snippet}
	</DataTable>
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: var(--sp-3);
		align-items: end;
	}
	.caret {
		display: inline-block;
		width: 12px;
		margin-right: 4px;
		transition: transform 120ms;
		color: var(--muted);
	}
	.caret.open {
		transform: rotate(90deg);
	}
	.detail {
		padding: var(--sp-2) var(--sp-3);
		background: color-mix(in srgb, var(--surface-2) 60%, transparent);
		border-top: 1px solid var(--border);
	}
	.detail :global(h3) {
		margin: var(--sp-2) 0 var(--sp-2);
		font-size: 12.5px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
	}
</style>
