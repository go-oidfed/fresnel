<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { TrustMarkIssuer } from '$lib/api/types';
	import { onMount } from 'svelte';

	let rows = $state<TrustMarkIssuer[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkIssuer | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMarkIssuer[]>('GET', '/trust-marks/issuers');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustMarkIssuer>('POST', '/trust-marks/issuers', { body: payload });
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
			await apiFetch<TrustMarkIssuer>('PATCH', `/trust-marks/issuers/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(i: TrustMarkIssuer | null): Promise<void> {
		if (!i) return;
		await apiFetch<void>('DELETE', `/trust-marks/issuers/${i.id}`);
		editing = null;
		load();
	}

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'issuer', label: 'Issuer (Entity ID)', required: true, placeholder: 'https://issuer.example.org' },
		{ name: 'description', label: 'Description' }
	];
	const EDIT_FIELDS: FieldConfig[] = [
		{ name: 'description', label: 'Description', nullable: true },
		{ name: 'trust_mark_types', label: 'Trust mark type IDs (replaces list)', type: 'array', itemType: 'number', placeholder: '1, 2, 3' }
	];
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Issuers</h1>
		<p class="muted page-desc">Register the entities authorized to issue trust marks of each type.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add issuer</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No trust mark issuers."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'issuer', label: 'Issuer' },
			{ key: 'description', label: 'Description' },
			{ key: 'types', label: 'Types', class: 'num' }
		]}
		onRowClick={(r) => (editing = r as TrustMarkIssuer)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'types'}
				{(r as TrustMarkIssuer).trust_mark_types?.length ?? 0}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add issuer' : `Edit issuer ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: CREATE_FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<RecordForm config={{ fields: EDIT_FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={update} onCancel={() => (editing = null)} />
					<hr />
					<ConfirmAction label="Delete this issuer" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
