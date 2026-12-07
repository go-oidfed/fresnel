<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import type { AuditLog, AuditLogEntry } from '$lib/api/types';
	import { ApiError } from '$lib/api/errors';
	import DataTable from '$lib/components/DataTable.svelte';
	import Pagination from '$lib/components/Pagination.svelte';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import JsonBlock from '$lib/components/JsonBlock.svelte';
	import { AUTH_METHODS, OUTCOMES } from '$lib/api/types';
	import { onMount } from 'svelte';

	let since = $state('');
	let until = $state('');
	let type = $state('');
	let resourceType = $state('');
	let resourceId = $state('');
	let actor = $state('');
	let authMethod = $state('');
	let outcome = $state('');
	let limit = $state(50);
	let offset = $state(0);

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
					type: type.trim() || undefined,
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
		return new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19);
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
					since = until = type = resourceType = resourceId = actor = authMethod = outcome = '';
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
			Type
			<input class="input mono" placeholder="e.g. created, subordinate_status_replaced" bind:value={type} onchange={apply} />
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
			<select class="select" bind:value={limit} onchange={apply}>
				{#each [10, 25, 50, 100] as l (l)}
					<option value={l}>{l}</option>
				{/each}
			</select>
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
			{ key: 'type', label: 'Event' },
			{ key: 'resource_type', label: 'Resource' },
			{ key: 'resource_id', label: 'Resource id' },
			{ key: 'actor', label: 'Actor' },
			{ key: 'auth_method', label: 'Auth' },
			{ key: 'outcome', label: 'Outcome' },
			{ key: '_expand', label: '' }
		]}
		onRowClick={(r) => (expanded = expanded === (r as AuditLogEntry).id ? null : (r as AuditLogEntry).id)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'timestamp'}
				<span class="mono">{fmtTs(Number((r as AuditLogEntry).timestamp))}</span>
			{:else if c.key === 'type'}
				<span class="mono">{((r as AuditLogEntry).type)}</span>
			{:else if c.key === 'resource_id'}
				<span class="mono">{((r as AuditLogEntry).resource_id)}</span>
			{:else if c.key === 'actor'}
				<span class="mono">{((r as AuditLogEntry).actor) ?? '—'}</span>
			{:else if c.key === 'auth_method'}
				<StatusBadge status={(r as AuditLogEntry).auth_method} />
			{:else if c.key === 'outcome'}
				<StatusBadge status={(r as AuditLogEntry).outcome} />
			{:else if c.key === '_expand'}
				<button
					class="btn btn-ghost btn-sm"
					onclick={(e) => {
						e.stopPropagation();
						expanded = expanded === (r as AuditLogEntry).id ? null : (r as AuditLogEntry).id;
					}}
				>
					{expanded === (r as AuditLogEntry).id ? '−' : '+'}
				</button>
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if expanded != null && log}
		{@const entry = log.events.find((e) => e.id === expanded)}
		{#if entry}
			<div class="card">
				<h2>Entry #{entry.id} — {entry.type}</h2>
				<dl class="dl">
					<dt>HTTP</dt>
					<dd class="kv-value">{entry.http_method ?? '—'} {entry.http_path ?? ''}</dd>
					<dt>Request id</dt>
					<dd class="kv-value">{entry.request_id ?? '—'}</dd>
					<dt>Message</dt>
					<dd>{entry.message ?? '—'}</dd>
				</dl>
				{#if entry.data_before !== undefined}
					<h3>Before</h3>
					<JsonBlock value={entry.data_before} />
				{/if}
				{#if entry.data_after !== undefined}
					<h3>After</h3>
					<JsonBlock value={entry.data_after} />
				{/if}
			</div>
		{/if}
	{/if}
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
		gap: var(--sp-3);
		align-items: end;
	}
</style>
