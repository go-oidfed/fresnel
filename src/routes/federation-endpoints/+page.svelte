<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { FederationEndpoint } from '$lib/api/types';
	import { ENDPOINT_TYPES } from '$lib/api/types';

	let rows = $state<FederationEndpoint[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<FederationEndpoint | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<FederationEndpoint[]>('GET', '/federation-endpoints');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<FederationEndpoint>('POST', '/federation-endpoints', { body: payload });
			creating = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function update(payload: Record<string, unknown>): Promise<void> {
		if (!editing) return;
		busy = true;
		try {
			await apiFetch<FederationEndpoint>('PATCH', `/federation-endpoints/${encodeURIComponent(editing.type)}`, {
				body: payload
			});
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(e: FederationEndpoint | null): Promise<void> {
		if (!e) return;
		await apiFetch<void>('DELETE', `/federation-endpoints/${encodeURIComponent(e.type)}`);
		editing = null;
		load();
	}

	const FIELDS: FieldConfig[] = [
		{ name: 'type', label: 'Endpoint type', type: 'select', options: [...ENDPOINT_TYPES], required: true },
		{ name: 'path', label: 'Internal path', placeholder: '/' + 'fetch (null = disabled)' },
		{ name: 'url', label: 'External URL (auto-derived if empty)' },
		{ name: 'auth_enabled', label: 'Auth (private_key_jwt)', type: 'boolean' },
		{ name: 'config', label: 'Config (JSON blob)', type: 'textarea', rows: 3 },
		{ name: 'auth_trust_anchors', label: 'Auth trust anchors', type: 'array', placeholder: 'comma-separated entity IDs' }
	];
import { onMount } from 'svelte';

onMount(() => {
	load();
});
</script>

<div class="page">
	<div class="page-header">
		<h1>Federation Endpoints</h1>
		<p class="muted page-desc">Configure the federation endpoints this entity exposes and per-endpoint authentication.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add endpoint</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="type"
		empty="No federation endpoints configured."
		columns={[
			{ key: 'type', label: 'Type' },
			{ key: 'path', label: 'Path' },
			{ key: 'url', label: 'URL' },
			{ key: 'auth_enabled', label: 'Auth' }
		]}
		onRowClick={(r) => (editing = r as FederationEndpoint)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'type'}
				<span class="mono">{(r as FederationEndpoint).type}</span>
			{:else if c.key === 'auth_enabled'}
				{(r as FederationEndpoint).auth_enabled ? 'yes' : 'no'}
			{:else}
				<span class="mono">{((r as Record<string, unknown>)[c.key] as string | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add Federation Endpoint' : `Edit Endpoint ${editing?.type ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				<RecordForm
					config={{ fields: FIELDS }}
					value={editing ?? {}}
					submitLabel={creating ? 'Create' : 'Update'}
					submitting={busy}
					onSubmit={creating ? create : update}
					onCancel={() => ((creating = false), (editing = null))}
				/>
				{#if editing}
					<hr />
					<ConfirmAction label="Delete this endpoint" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
