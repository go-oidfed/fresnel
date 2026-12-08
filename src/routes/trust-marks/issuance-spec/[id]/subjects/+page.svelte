<script lang="ts">
	import { page } from '$app/state';
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { TrustMarkSubject } from '$lib/api/types';
	import { ENTITY_STATUSES } from '$lib/api/types';
	import { onMount } from 'svelte';
	import { hasFeature } from '$lib/api/info.svelte';

	const specId = $derived(String(page.params.id));
	const base = $derived(`/trust-marks/issuance-spec/${specId}`);

	let rows = $state<TrustMarkSubject[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkSubject | null>(null);
	let busy = $state(false);
	let statusFilter = $state('');

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMarkSubject[]>('GET', `${base}/subjects`, {
				query: { status: statusFilter || undefined }
			});
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<TrustMarkSubject>('POST', `${base}/subjects`, { body: payload });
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
			await apiFetch<TrustMarkSubject>('PATCH', `${base}/subjects/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(s: TrustMarkSubject | null): Promise<void> {
		if (!s) return;
		await apiFetch<void>('DELETE', `${base}/subjects/${s.id}`);
		editing = null;
		load();
	}

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://subject.example.org' },
		{ name: 'status', label: 'Status', type: 'select', options: [...ENTITY_STATUSES], required: true },
		{ name: 'description', label: 'Description' },
		{ name: 'additional_claims', label: 'Additional claims', type: 'json', rows: 4, jsonHint: '{"level":"premium"}' }
	];
	const EDIT_FIELDS = $derived<FieldConfig[]>([
		{ name: 'status', label: 'Status', type: 'select', options: [...ENTITY_STATUSES], required: true },
		...(hasFeature('conditional_status')
			? [{ name: 'expected_status', label: 'Expected status (CAS)', type: 'select' as const, options: [...ENTITY_STATUSES] }]
			: []),
		{ name: 'description', label: 'Description', nullable: true },
		{ name: 'additional_claims', label: 'Additional claims', type: 'json', rows: 4, nullable: true }
	]);

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Issuance Spec <span class="mono">#{specId}</span> · Subjects</h1>
		<p class="muted page-desc">Manage the subjects that may receive trust marks under this issuance spec.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add subject</button>
			<a class="btn btn-sm" href="/trust-marks/issuance-spec">← Specs</a>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="card-tight filters">
		<label class="field">
			Status
			<select class="select" bind:value={statusFilter} onchange={load}>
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
		empty="No subjects for this spec."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'entity_id', label: 'Entity ID' },
			{ key: 'status', label: 'Status' },
			{ key: 'description', label: 'Description' }
		]}
		onRowClick={(r) => (editing = r as TrustMarkSubject)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'status'}
				<StatusBadge status={(r as TrustMarkSubject).status} />
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add subject' : `Edit subject ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: CREATE_FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<RecordForm config={{ fields: EDIT_FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={update} onCancel={() => (editing = null)} />
					<hr />
					<ConfirmAction label="Delete this subject" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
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
