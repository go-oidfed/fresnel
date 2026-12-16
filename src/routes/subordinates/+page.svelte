<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import RecordForm from '#lib/components/RecordForm.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import EntityTypeBadges from '#lib/components/EntityTypeBadges.svelte';
	import type { FieldConfig } from '#lib/components/RecordForm.svelte';
	import type { Subordinate } from '#lib/api/types.ts';
	import { ENTITY_STATUSES } from '#lib/api/types.ts';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';

	let rows = $state<Subordinate[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let busy = $state(false);
	let entityType = $state(page.url.searchParams.get('entity_type') ?? '');
	let status = $state(page.url.searchParams.get('status') ?? '');

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<Subordinate[]>('GET', '/subordinates', {
				query: { entity_type: entityType.trim() || undefined, status: status || undefined }
			});
			const params = new URLSearchParams();
			if (entityType.trim()) params.set('entity_type', entityType.trim());
			if (status) params.set('status', status);
			const qs = params.toString();
			goto(qs ? `?${qs}` : '/subordinates', { replaceState: true });
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			const created = await apiFetch<Subordinate>('POST', '/subordinates', { body: payload });
			creating = false;
			goto(`/subordinates/${created.id}`);
		} finally {
			busy = false;
		}
	}

	const FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://subordinate.example.com' },
		{ name: 'status', label: 'Status', type: 'select', options: [...ENTITY_STATUSES], required: true },
		{ name: 'description', label: 'Description' },
		{ name: 'registered_entity_types', label: 'Registered entity types', type: 'array', placeholder: 'openid_provider, relying_party' },
		{ name: 'jwks', label: 'JWKS (required when active)', type: 'json', rows: 6, jsonHint: '{"keys":[{"kty":"EC","crv":"P-256","kid":"…","x":"…","y":"…"}]}' },
		{ name: 'enable_jwks_update', label: 'Periodic JWKS refresh', type: 'boolean' },
		{ name: 'jwks_poll_interval', label: 'JWKS poll interval (s)', type: 'number' }
	];
import { onMount } from 'svelte';

onMount(() => {
	load();
});
</script>

<div class="page">
	<div class="page-header">
		<h1>Subordinates</h1>
		<p class="muted page-desc">Register, configure, and manage the entities this one is superior to.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add subordinate</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="card-tight filters">
		<label class="field">
			Entity type
			<input class="input mono" placeholder="openid_provider" bind:value={entityType} onchange={load} />
		</label>
		<label class="field">
			Status
			<select class="select" bind:value={status} onchange={load}>
				<option value="">all</option>
				{#each ENTITY_STATUSES as s (s)}
					<option value={s}>{s}</option>
				{/each}
			</select>
		</label>
	</div>

	<DataTable
		{rows}
		rowKey="id"
		empty="No subordinates."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'entity_id', label: 'Entity ID' },
			{ key: 'status', label: 'Status' },
			{ key: 'registered_entity_types', label: 'Entity types' },
			{ key: 'description', label: 'Description' }
		]}
		onRowClick={(r) => goto(`/subordinates/${(r as Subordinate).id}`)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'status'}
				<StatusBadge status={(r as Subordinate).status} />
			{:else if c.key === 'registered_entity_types'}
				<EntityTypeBadges types={(r as Subordinate).registered_entity_types} />
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>Add Subordinate</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => (creating = false)}>✕</button>
				</div>
				<RecordForm config={{ fields: FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
			</div>
		</div>
	{/if}
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: var(--sp-3);
		align-items: end;
	}
</style>
