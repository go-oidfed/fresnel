<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import { hasFeature } from '$lib/api/info.svelte';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { TrustMarkSpec } from '$lib/api/types';
	import { onMount } from 'svelte';

	let rows = $state<TrustMarkSpec[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkSpec | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMarkSpec[]>('GET', '/trust-marks/issuance-spec');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustMarkSpec>('POST', '/trust-marks/issuance-spec', { body: payload });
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
			await apiFetch<TrustMarkSpec>('PATCH', `/trust-marks/issuance-spec/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(s: TrustMarkSpec | null): Promise<void> {
		if (!s) return;
		await apiFetch<void>('DELETE', `/trust-marks/issuance-spec/${s.id}`);
		editing = null;
		load();
	}

	const FIELDS = $derived<FieldConfig[]>([
		{ name: 'trust_mark_type', label: 'Trust mark type', required: true, placeholder: 'https://example.org/trust-marks/foobar' },
		{ name: 'description', label: 'Description' },
		{ name: 'lifetime', label: 'Lifetime (s)', type: 'number' },
		{ name: 'ref', label: 'Ref URL', type: 'text' },
		{ name: 'logo_uri', label: 'Logo URL', type: 'text' },
		{ name: 'delegation_jwt', label: 'Delegation JWT', type: 'textarea', rows: 3 },
		{ name: 'additional_claims', label: 'Additional claims', type: 'json', rows: 4, jsonHint: '{"level":"standard"}' },
		...(hasFeature('eligibility_check')
			? [{ name: 'eligibility_config', label: 'Eligibility config', type: 'eligibility' as const }]
			: []),
		{ name: 'cache_ttl', label: 'Cache TTL (s, 0 = off)', type: 'number' }
	]);

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Issuance Specs</h1>
		<p class="muted page-desc">Define trust mark issuance specifications and who may hold them.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ New spec</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No issuance specs. An issuer must be configured for this surface to appear."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'trust_mark_type', label: 'Type' },
			{ key: 'lifetime', label: 'Lifetime (s)', class: 'num' },
			{ key: 'cache_ttl', label: 'Cache (s)', class: 'num' },
			{ key: 'subjects', label: '' }
		]}
		onRowClick={(r) => (editing = r as TrustMarkSpec)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'subjects'}
				{#if hasFeature('trust_mark_subjects')}
					<a class="btn btn-sm" href={`/trust-marks/issuance-spec/${(r as TrustMarkSpec).id}/subjects`} onclick={(e) => e.stopPropagation()}>
						Subjects →
					</a>
				{/if}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'New issuance spec' : `Edit spec ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<RecordForm config={{ fields: FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={update} onCancel={() => (editing = null)} />
					<hr />
					<ConfirmAction label="Delete this spec" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
