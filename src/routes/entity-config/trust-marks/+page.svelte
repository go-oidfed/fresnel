<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { TrustMark } from '$lib/api/types';

	const PATH = '/entity-configuration/config/trust-marks';

	let rows = $state<TrustMark[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMark | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMark[]>('GET', PATH);
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustMark>('POST', PATH, { body: payload });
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
			await apiFetch<TrustMark>('PATCH', `${PATH}/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(m: TrustMark | null): Promise<void> {
		if (!m) return;
		await apiFetch<void>('DELETE', `${PATH}/${m.id}`);
		load();
	}

	const FIELDS: FieldConfig[] = [
		{ name: 'trust_mark_type', label: 'Trust mark type', required: true, placeholder: 'https://example.org/trust-mark-types/op' },
		{ name: 'trust_mark_issuer', label: 'Issuer (external fetching)', placeholder: 'https://issuer.example.org' },
		{ name: 'trust_mark', label: 'Trust mark JWT (direct)', type: 'textarea', rows: 4, placeholder: 'eyJhbGciOi…' },
		{ name: 'refresh', label: 'Auto refresh', type: 'boolean' },
		{ name: 'min_lifetime', label: 'Min lifetime (s)', type: 'number' },
		{ name: 'refresh_grace_period', label: 'Refresh grace (s)', type: 'number' },
		{ name: 'refresh_rate_limit', label: 'Refresh rate limit (s)', type: 'number' },
		{
			name: 'self_issuance_spec',
			label: 'Self-issuance spec',
			type: 'json',
			rows: 5,
			jsonHint: '{"lifetime":86400,"logo_uri":"https://…","additional_claims":{}}',
			jsonSchema: {
				closed: true,
				fields: [
					{ key: 'lifetime', type: 'number' },
					{ key: 'ref' },
					{ key: 'logo_uri' },
					{ key: 'additional_claims', type: 'object' },
					{ key: 'include_extra_claims_in_info', type: 'boolean' }
				]
			}
		}
	];
import { onMount } from 'svelte';

onMount(() => {
	load();
});
</script>

<div class="page">
	<div class="page-header">
		<h1>Entity Config · Trust Marks</h1>
		<p class="muted page-desc">Choose which trust marks are published in this entity's configuration and how each one is sourced.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add trust mark</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No trust marks in the entity configuration."
		columns={[
			{ key: 'trust_mark_type', label: 'Type' },
			{ key: 'trust_mark_issuer', label: 'Issuer' },
			{ key: 'refresh', label: 'Refresh' },
			{ key: 'min_lifetime', label: 'Min lifetime', class: 'num' },
			{ key: 'id', label: 'Id', class: 'num' }
		]}
		onRowClick={(r) => (editing = r as TrustMark)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'refresh'}
				{(r as TrustMark).refresh ? 'yes' : 'no'}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add trust mark' : `Edit trust mark ${editing?.id ?? ''}`}</h2>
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
					<ConfirmAction label="Delete this trust mark" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
