<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import RecordForm from '#lib/components/RecordForm.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '#lib/components/RecordForm.svelte';
	import type { TrustAnchor } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	let rows = $state<TrustAnchor[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustAnchor | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustAnchor[]>('GET', '/trust-anchors');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustAnchor>('POST', '/trust-anchors', { body: payload });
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
			// PATCH: entity_id rename is supported (409 on collision); the
			// record is addressed by its stable numeric id.
			await apiFetch<TrustAnchor>('PATCH', `/trust-anchors/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(t: TrustAnchor | null): Promise<void> {
		if (!t) return;
		await apiFetch<void>('DELETE', `/trust-anchors/${t.id}`);
		editing = null;
		load();
	}

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://trust-anchor.example.org' },
		{ name: 'jwks', label: 'Initial JWKS (optional)', type: 'json', raw: true, rows: 6, jsonHint: '{"keys":[...]}' },
		{ name: 'enable_jwks_update', label: 'Automatically refresh JWKS', type: 'boolean' },
		{ name: 'key_poll_interval', label: 'Poll interval (0 = derived)', type: 'number', when: { field: 'enable_jwks_update' } }
	];
	const EDIT_FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://trust-anchor.example.org' },
		{ name: 'jwks', label: 'JWKS (null clears)', type: 'json', raw: true, rows: 6, nullable: true, jsonHint: '{"keys":[...]}' },
		{ name: 'enable_jwks_update', label: 'Automatically refresh JWKS', type: 'boolean' },
		{ name: 'key_poll_interval', label: 'Poll interval (0 = derived)', type: 'number', when: { field: 'enable_jwks_update' } }
	];

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Anchors</h1>
		<p class="muted page-desc">Manage the trust anchors used to validate federation artifacts.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add trust anchor</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No trust anchors."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'entity_id', label: 'Entity ID' },
			{ key: 'enable_jwks_update', label: 'JWKS update' },
			{ key: 'key_poll_interval', label: 'Poll interval', class: 'num' },
			{ key: '_keys', label: 'Keys', class: 'num' }
		]}
		onRowClick={(r) => (editing = r as TrustAnchor)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'enable_jwks_update'}
				{(r as TrustAnchor).enable_jwks_update ? 'yes' : 'no'}
			{:else if c.key === '_keys'}
				{((r as TrustAnchor).jwks?.keys?.length ?? 0) as number}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add Trust Anchor' : `Edit Trust Anchor ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: CREATE_FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<RecordForm config={{ fields: EDIT_FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={update} onCancel={() => (editing = null)} />
					<hr />
					<ConfirmAction label="Delete this trust anchor" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
