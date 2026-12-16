<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import RecordForm from '#lib/components/RecordForm.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import IdChecklist from '#lib/components/IdChecklist.svelte';
	import type { FieldConfig } from '#lib/components/RecordForm.svelte';
	import type { TrustMarkIssuer, TrustMarkType } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	let rows = $state<TrustMarkIssuer[]>([]);
	let types = $state<TrustMarkType[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkIssuer | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			const [i, t] = await Promise.all([
				apiFetch<TrustMarkIssuer[]>('GET', '/trust-marks/issuers'),
				apiFetch<TrustMarkType[]>('GET', '/trust-marks/types')
			]);
			rows = i;
			types = t;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	onMount(load);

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

	// edit (PatchTrustMarkIssuer): description + trust mark type associations.
	let eDescription = $state('');
	let eTypes = $state<(string | number)[]>([]);
	let eErr = $state<string | null>(null);

	function openEdit(i: TrustMarkIssuer): void {
		editing = i;
		eDescription = i.description ?? '';
		eTypes = (i.trust_mark_types ?? []).map((t) =>
			typeof t === 'object' && t !== null ? (t as TrustMarkType).id : (t as string | number)
		);
		eErr = null;
	}

	async function update(): Promise<void> {
		if (!editing) return;
		eErr = null;
		// PATCH trust_mark_types expects an array of string ids (always sent, so
		// an empty selection clears the association).
		const payload: Record<string, unknown> = {};
		if (eDescription.trim()) payload.description = eDescription.trim();
		payload.trust_mark_types = eTypes.map(String);
		busy = true;
		try {
			await apiFetch<TrustMarkIssuer>('PATCH', `/trust-marks/issuers/${editing.id}`, { body: payload });
			editing = null;
			load();
		} catch (e) {
			eErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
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
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Issuers</h1>
		<p class="muted page-desc">Manage the entities authorized to issue trust marks.</p>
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
			{ key: 'types', label: 'Trust mark types', class: 'num' }
		]}
		onRowClick={(r) => openEdit(r as TrustMarkIssuer)}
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
					<h2>{creating ? 'Add trust mark issuer' : `Edit issuer ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: CREATE_FIELDS }} value={{}} submitLabel="Create" submitting={busy} onSubmit={create} onCancel={() => (creating = false)} />
				{:else if editing}
					<form class="form" onsubmit={(e) => { e.preventDefault(); update(); }}>
						<label class="field">
							<span class="lbl">Issuer</span>
							<input class="input mono" value={editing.issuer} disabled />
						</label>
						<label class="field">
							<span class="lbl">Description</span>
							<input class="input" placeholder="optional" bind:value={eDescription} />
						</label>
						<div class="field">
							<span class="lbl">Trust mark types</span>
							<IdChecklist
								options={types.map((t) => ({ id: t.id, label: t.trust_mark_type, sub: t.description }))}
								value={eTypes}
								onchange={(ids) => (eTypes = ids)}
							/>
							{#if eTypes.length === 0}<p class="muted hint">This issuer is not linked to any trust mark type.</p>{/if}
						</div>
						{#if eErr}<div class="err">{eErr}</div>{/if}
						<div class="actions">
							<button type="button" class="btn" onclick={() => (editing = null)}>Cancel</button>
							<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}Update</button>
						</div>
					</form>
					<hr />
					<ConfirmAction label="Delete this issuer" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.lbl {
		font-size: 12.5px;
		font-weight: 600;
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
	.hint {
		font-size: 12px;
		margin-top: 6px;
	}
</style>
