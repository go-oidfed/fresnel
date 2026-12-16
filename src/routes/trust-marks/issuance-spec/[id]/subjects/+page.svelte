<script lang="ts">
	import { page } from '$app/state';
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import RecordForm from '#lib/components/RecordForm.svelte';
	import StatusBadge from '#lib/components/StatusBadge.svelte';
	import AdditionalClaimsEditor from '#lib/components/AdditionalClaimsEditor.svelte';
	import type { FieldConfig } from '#lib/components/RecordForm.svelte';
	import type { TrustMarkSubject } from '#lib/api/types.ts';
	import { ENTITY_STATUSES } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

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

	// ---- bespoke edit (merge-patch + compare-and-swap on status) ----
	let eStatus = $state('');
	let eDescription = $state('');
	let eClaims = $state<Record<string, unknown> | null>(null);
	let eErr = $state<string | null>(null);

	function openEdit(s: TrustMarkSubject): void {
		editing = s;
		eStatus = s.status;
		eDescription = s.description ?? '';
		eClaims = s.additional_claims ?? null;
		eErr = null;
	}

	async function update(): Promise<void> {
		if (!editing) return;
		eErr = null;
		const payload: Record<string, unknown> = {
			// Always guard the status change with CAS using the current status as
			// the expected value (mirrors the subordinate status flow).
			status: eStatus,
			expected_status: editing.status
		};
		if (eDescription.trim()) payload.description = eDescription.trim();
		else payload.description = null; // clear
		if (eClaims && Object.keys(eClaims).length) payload.additional_claims = eClaims;
		else payload.additional_claims = null; // clear
		busy = true;
		try {
			await apiFetch<TrustMarkSubject>('PATCH', `${base}/subjects/${editing.id}`, { body: payload });
			editing = null;
			load();
		} catch (e) {
			eErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://subject.example.org' },
		{ name: 'status', label: 'Status', type: 'select', options: [...ENTITY_STATUSES], required: true },
		{ name: 'description', label: 'Description' }
	];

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
			{ key: 'description', label: 'Description' },
			{ key: 'claims', label: 'Additional claims', class: 'num' }
		]}
		onRowClick={(r) => openEdit(r as TrustMarkSubject)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'status'}
				<StatusBadge status={(r as TrustMarkSubject).status} />
			{:else if c.key === 'claims'}
				{((r as TrustMarkSubject).additional_claims ? Object.keys((r as TrustMarkSubject).additional_claims as object).length : 0) || '—'}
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
					<form class="form" onsubmit={(e) => { e.preventDefault(); update(); }}>
						<label class="field">
							<span class="lbl">Entity ID</span>
							<input class="input mono" value={editing.entity_id} disabled />
						</label>
						<label class="field">
							<span class="lbl">Status</span>
							<select class="select" bind:value={eStatus}>
								{#each ENTITY_STATUSES as s (s)}
									<option value={s}>{s}</option>
								{/each}
							</select>
							<span class="helper">The change is conditional (compare-and-swap) against the current status.</span>
						</label>
						<label class="field">
							<span class="lbl">Description</span>
							<input class="input" bind:value={eDescription} />
						</label>
						<div class="field">
							<span class="lbl">Additional claims</span>
							<AdditionalClaimsEditor value={eClaims} onchange={(v) => (eClaims = v)} />
						</div>
						{#if eErr}<div class="err">{eErr}</div>{/if}
						<div class="actions">
							<button type="button" class="btn" onclick={() => (editing = null)}>Cancel</button>
							<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}Update</button>
						</div>
					</form>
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
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.lbl {
		font-size: 12.5px;
		font-weight: 600;
	}
	.helper {
		display: block;
		font-size: 11.5px;
		color: var(--muted);
		margin-top: 4px;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--sp-2);
	}
	.err {
		color: var(--error);
		font-size: 12px;
		font-family: var(--mono);
	}
</style>
