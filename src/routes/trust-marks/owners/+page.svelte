<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import IdChecklist from '#lib/components/IdChecklist.svelte';
	import type { TrustMarkOwner, TrustMarkType } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	const JWKS_HINT = '{"keys":[{"kty":"EC","crv":"P-256","kid":"…"}]}';

	let rows = $state<TrustMarkOwner[]>([]);
	let types = $state<TrustMarkType[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkOwner | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			const [o, t] = await Promise.all([
				apiFetch<TrustMarkOwner[]>('GET', '/trust-marks/owners'),
				apiFetch<TrustMarkType[]>('GET', '/trust-marks/types')
			]);
			rows = o;
			types = t;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	onMount(load);

	function rawJwks(jwks: unknown): string {
		return jwks === undefined || jwks === null ? '' : JSON.stringify(jwks, null, 2);
	}

	// ------- create (entity_id + jwks) -------
	let cEntity = $state('');
	let cJwks = $state('');
	let cDesc = $state('');
	let cErr = $state<string | null>(null);

	function openCreate(): void {
		cEntity = '';
		cJwks = '';
		cDesc = '';
		cErr = null;
		creating = true;
	}

	async function create(): Promise<void> {
		cErr = null;
		let body: Record<string, unknown>;
		try {
			if (!cEntity.trim()) throw new Error('Entity ID is required');
			if (!cJwks.trim()) throw new Error('JWKS is required');
			const jwks = JSON.parse(cJwks);
			if (jwks === null || typeof jwks !== 'object' || Array.isArray(jwks)) throw new Error('JWKS must be an object like {"keys":[…]}, not a bare value');
			body = { entity_id: cEntity.trim(), jwks };
		} catch (e) {
			cErr = e instanceof Error ? `JWKS JSON: ${e.message}` : String(e);
			return;
		}
		busy = true;
		try {
			const created = await apiFetch<TrustMarkOwner>('POST', '/trust-marks/owners', { body });
			// AddTrustMarkOwnerCreate has no description field; set it via PATCH after creation.
			if (cDesc.trim()) {
				await apiFetch<TrustMarkOwner>('PATCH', `/trust-marks/owners/${created.id}`, { body: { description: cDesc.trim() } });
			}
			creating = false;
			load();
		} catch (e) {
			cErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
		} finally {
			busy = false;
		}
	}

	// ------- edit (PatchTrustMarkOwner) -------
	let eDescription = $state('');
	let eJwks = $state('');
	let eClearJwks = $state(false);
	let eTypes = $state<(string | number)[]>([]);
	let eErr = $state<string | null>(null);

	function openEdit(o: TrustMarkOwner): void {
		editing = o;
		eDescription = o.description ?? '';
		eJwks = rawJwks(o.jwks);
		eClearJwks = false;
		eTypes = (o.trust_mark_types ?? []).map((t) =>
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
		if (eClearJwks) {
			payload.jwks = null;
		} else if (eJwks.trim()) {
			try {
				payload.jwks = JSON.parse(eJwks);
			} catch (err) {
				eErr = `JWKS JSON: ${err instanceof Error ? err.message : String(err)}`;
				return;
			}
		}
		payload.trust_mark_types = eTypes.map(String);
		busy = true;
		try {
			await apiFetch<TrustMarkOwner>('PATCH', `/trust-marks/owners/${editing.id}`, { body: payload });
			editing = null;
			load();
		} catch (e) {
			eErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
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
</script>

<div class="page">
	<div class="page-header">
		<h1>Trust Mark Owners</h1>
		<p class="muted page-desc">Manage the entities that own trust marks.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={openCreate}>+ Add owner</button>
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
			{ key: 'types', label: 'Trust mark types', class: 'num' }
		]}
		onRowClick={(r) => openEdit(r as TrustMarkOwner)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'types'}
				{(r as TrustMarkOwner).trust_mark_types?.length ?? 0}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add trust mark owner' : `Edit owner ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>

				{#if creating}
					<form class="form" onsubmit={(e) => { e.preventDefault(); create(); }}>
						<label class="field">
							<span class="lbl">Entity ID *</span>
							<input class="input mono" placeholder="https://owner.example.org" bind:value={cEntity} />
						</label>
						<label class="field">
							<span class="lbl">Description</span>
							<input class="input" placeholder="optional" bind:value={cDesc} />
						</label>
						<label class="field">
							<span class="lbl">JWKS *</span>
							<textarea class="textarea mono" rows={6} placeholder={JWKS_HINT} bind:value={cJwks}></textarea>
						</label>
						{#if cErr}<div class="err">{cErr}</div>{/if}
						<div class="actions">
							<button type="button" class="btn" onclick={() => (creating = false)}>Cancel</button>
							<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}Create</button>
						</div>
					</form>
				{:else if editing}
					<form class="form" onsubmit={(e) => { e.preventDefault(); update(); }}>
						<label class="field">
							<span class="lbl">Entity ID</span>
							<input class="input mono" value={editing.entity_id} disabled />
						</label>
						<label class="field">
							<span class="lbl">Description</span>
							<input class="input" placeholder="optional" bind:value={eDescription} />
						</label>
						<div class="field">
							<span class="lbl">JWKS</span>
							<label class="clear">
								<input class="checkbox" type="checkbox" bind:checked={eClearJwks} />
								Clear JWKS (set null)
							</label>
							<textarea class="textarea mono" rows={6} placeholder={JWKS_HINT} bind:value={eJwks}></textarea>
						</div>
						<div class="field">
							<span class="lbl">Trust mark types</span>
							<IdChecklist
								options={types.map((t) => ({ id: t.id, label: t.trust_mark_type, sub: t.description }))}
								value={eTypes}
								onchange={(ids) => (eTypes = ids)}
							/>
							{#if eTypes.length === 0}<p class="muted hint">This owner is not linked to any trust mark type.</p>{/if}
						</div>
						{#if eErr}<div class="err">{eErr}</div>{/if}
						<div class="actions">
							<button type="button" class="btn" onclick={() => (editing = null)}>Cancel</button>
							<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}Update</button>
						</div>
					</form>
					<hr />
					<ConfirmAction label="Delete this owner" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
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
	.clear {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		color: var(--muted);
		margin-bottom: 6px;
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
	.textarea {
		min-height: 140px;
	}
</style>
