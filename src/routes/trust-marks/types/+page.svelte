<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { TrustMarkType } from '$lib/api/types';
	import { onMount } from 'svelte';

	let rows = $state<TrustMarkType[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkType | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMarkType[]>('GET', '/trust-marks/types');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustMarkType>('POST', '/trust-marks/types', { body: payload });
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
			await apiFetch<TrustMarkType>('PATCH', `/trust-marks/types/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(t: TrustMarkType | null): Promise<void> {
		if (!t) return;
		await apiFetch<void>('DELETE', `/trust-marks/types/${t.id}`);
		editing = null;
		load();
	}

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'trust_mark_type', label: 'Trust mark type', required: true, placeholder: 'https://example.org/trust-marks/op' },
		{ name: 'trust_mark_issuers', label: 'Issuers (JSON array)', type: 'json', rows: 4, jsonHint: '[{"issuer":"https://issuer.example.org"}]' },
		{ name: 'trust_mark_owner', label: 'Owner (JSON)', type: 'json', rows: 4, jsonHint: '{"owner_id":1} or {"entity_id":"https://…","jwks":{"keys":[]}}' }
	];
	const EDIT_FIELDS: FieldConfig[] = [
		{ name: 'description', label: 'Description', nullable: true },
		{ name: 'trust_mark_issuers', label: 'Issuer IDs (replaces list)', type: 'json', rows: 3, jsonHint: '[1, 2]' },
		{ name: 'trust_mark_owner', label: 'Owner id (null clears)', type: 'number', nullable: true }
	];
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Types</h1>
		<p class="muted page-desc">Define the trust mark types this federation recognizes.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add type</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No trust mark types."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'trust_mark_type', label: 'Type' },
			{ key: 'description', label: 'Description' },
			{ key: 'owner', label: 'Owner' },
			{ key: 'issuers', label: 'Issuers', class: 'num' }
		]}
		onRowClick={(r) => (editing = r as TrustMarkType)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'owner'}
				{#if (r as TrustMarkType).trust_mark_owner}
					<span class="mono">{(r as TrustMarkType).trust_mark_owner?.entity_id}</span>
				{:else}
					<span class="muted">—</span>
				{/if}
			{:else if c.key === 'issuers'}
				{(r as TrustMarkType).trust_mark_issuers?.length ?? 0}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add trust mark type' : `Edit type ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: CREATE_FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<RecordForm config={{ fields: EDIT_FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={update} onCancel={() => (editing = null)} />
					<hr />
					<ConfirmAction label="Delete this type" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
