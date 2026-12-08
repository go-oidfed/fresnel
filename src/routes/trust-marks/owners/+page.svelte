<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { TrustMarkOwner } from '$lib/api/types';
	import { onMount } from 'svelte';

	let rows = $state<TrustMarkOwner[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkOwner | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMarkOwner[]>('GET', '/trust-marks/owners');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustMarkOwner>('POST', '/trust-marks/owners', { body: payload });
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
			await apiFetch<TrustMarkOwner>('PATCH', `/trust-marks/owners/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(o: TrustMarkOwner | null): Promise<void> {
		if (!o) return;
		await apiFetch<void>('DELETE', `/trust-marks/owners/${o.id}`);
		editing = null;
		load();
	}

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://owner.example.org' },
		{ name: 'jwks', label: 'JWKS', type: 'json', required: true, rows: 5, jsonHint: '{"keys":[{"kty":"EC","crv":"P-256","kid":"…"}]}' }
	];
	const EDIT_FIELDS: FieldConfig[] = [
		{ name: 'description', label: 'Description', nullable: true },
		{ name: 'jwks', label: 'JWKS (null clears)', type: 'json', rows: 5, nullable: true },
		{ name: 'trust_mark_types', label: 'Trust mark type IDs (replaces list)', type: 'array', itemType: 'number', placeholder: '1, 2, 3' }
	];
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Owners</h1>
		<p class="muted page-desc">Register trust mark owners and their signing keys.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add owner</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No trust mark owners."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'entity_id', label: 'Entity ID' },
			{ key: 'description', label: 'Description' },
			{ key: 'types', label: 'Types', class: 'num' },
			{ key: '_keys', label: 'Keys', class: 'num' }
		]}
		onRowClick={(r) => (editing = r as TrustMarkOwner)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'types'}
				{(r as TrustMarkOwner).trust_mark_types?.length ?? 0}
			{:else if c.key === '_keys'}
				{(r as TrustMarkOwner).jwks?.keys?.length ?? 0}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add owner' : `Edit owner ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: CREATE_FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<RecordForm config={{ fields: EDIT_FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={update} onCancel={() => (editing = null)} />
					<hr />
					<ConfirmAction label="Delete this owner" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
