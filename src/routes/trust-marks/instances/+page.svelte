<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import type { TrustMarkInstance, TrustMarkInstancesPage } from '#lib/api/types.ts';
	import { INSTANCE_STATES } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	let page = $state<TrustMarkInstancesPage | null>(null);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let typeFilter = $state('');
	let subFilter = $state('');
	let stateFilter = $state('');
	let limit = $state(50);
	let offset = $state(0);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			page = await apiFetch<TrustMarkInstancesPage>('GET', '/trust-marks/instances', {
				query: {
					trust_mark_type: typeFilter.trim() || undefined,
					sub: subFilter.trim() || undefined,
					state: stateFilter || undefined,
					limit,
					offset
				}
			});
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	function goPage(o: number): void {
		offset = o;
		load();
	}
	function fmtTs(v: number): string {
		return new Date(v * 1000).toISOString().slice(0, 19).replace('T', ' ');
	}
	const instances = $derived(page?.instances ?? []);
	// Suggestion pools from the already-loaded data.
	const typeSuggestions = $derived([...new Set(instances.map((i) => i.trust_mark_type).filter(Boolean))] as string[]);
	const subSuggestions = $derived([...new Set(instances.map((i) => i.subject).filter(Boolean))] as string[]);

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Instances</h1>
		<p class="muted page-desc">Review the trust marks this entity has issued or received.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="card-tight filters">
		<label class="field">
			Trust mark type
			<input class="input mono" list="inst-types" bind:value={typeFilter} onchange={load} />
			<datalist id="inst-types">
				{#each typeSuggestions as s (s)}<option value={s}></option>{/each}
			</datalist>
		</label>
		<label class="field">
			Subject (entity ID)
			<input class="input mono" list="inst-subs" bind:value={subFilter} onchange={load} />
			<datalist id="inst-subs">
				{#each subSuggestions as s (s)}<option value={s}></option>{/each}
			</datalist>
		</label>
		<label class="field">
			State
			<select class="select" bind:value={stateFilter} onchange={load}>
				<option value="">all</option>
				{#each INSTANCE_STATES as s (s)}
					<option value={s}>{s}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			Limit
			<input class="input" type="number" min="1" bind:value={limit} onchange={load} />
		</label>
	</div>

	{#if page && page.pagination.total > 0}
		<Pagination total={page.pagination.total} {limit} {offset} onPage={goPage} />
	{/if}

	<DataTable
		rows={instances as unknown[]}
		rowKey="jti"
		empty="No trust mark instances."
		columns={[
			{ key: 'jti', label: 'JTI' },
			{ key: 'trust_mark_type', label: 'Type' },
			{ key: 'subject', label: 'Subject' },
			{ key: 'issued_at', label: 'Issued' },
			{ key: 'expires_at', label: 'Expires' },
			{ key: 'state', label: 'State' }
		]}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'state'}
				<StatusBadge status={(r as TrustMarkInstance).state} />
			{:else if c.key === 'issued_at' || c.key === 'expires_at'}
				<span class="mono">{fmtTs((r as TrustMarkInstance)[c.key] as number)}</span>
			{:else}
				<span class="mono">{((r as Record<string, unknown>)[c.key] as string | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: var(--sp-3);
		align-items: end;
	}
</style>
