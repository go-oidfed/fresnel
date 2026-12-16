<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import IdChecklist from '#lib/components/IdChecklist.svelte';
	import IdRadioList from '#lib/components/IdRadioList.svelte';
	import type { TrustMarkType, TrustMarkIssuer, TrustMarkOwner } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	const JWKS_HINT = '{"keys":[{"kty":"EC","crv":"P-256","kid":"…"}]}';

	let rows = $state<TrustMarkType[]>([]);
	let issuers = $state<TrustMarkIssuer[]>([]);
	let owners = $state<TrustMarkOwner[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkType | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			const [t, i, o] = await Promise.all([
				apiFetch<TrustMarkType[]>('GET', '/trust-marks/types'),
				apiFetch<TrustMarkIssuer[]>('GET', '/trust-marks/issuers'),
				apiFetch<TrustMarkOwner[]>('GET', '/trust-marks/owners')
			]);
			rows = t;
			issuers = i;
			owners = o;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	onMount(load);

	const issuerOptions = $derived(issuers.map((i) => ({ id: i.id, label: i.issuer, sub: i.description })));
	const ownerOptions = $derived(owners.map((o) => ({ id: o.id, label: o.entity_id, sub: o.description })));

	// ------- create (AddTrustMarkType) -------
	let cType = $state('');
	let cDesc = $state('');
	let cIssuerIds = $state<(string | number)[]>([]);
	let cNewIssuer = $state('');
	let cOwnerMode = $state<'none' | 'existing' | 'new'>('none');
	let cOwnerId = $state<string | number | null>(null);
	let cNewOwnerEntity = $state('');
	let cNewOwnerJwks = $state('');
	let cNewOwnerDesc = $state('');
	let cErr = $state<string | null>(null);

	function openCreate(): void {
		cType = '';
		cDesc = '';
		cIssuerIds = [];
		cNewIssuer = '';
		cOwnerMode = 'none';
		cOwnerId = null;
		cNewOwnerEntity = '';
		cNewOwnerJwks = '';
		cNewOwnerDesc = '';
		cErr = null;
		creating = true;
	}

	/** Create a new issuer and add it to the selected set (same flow as edit). */
	async function addIssuerCreate(): Promise<void> {
		const entity = cNewIssuer.trim();
		if (!entity) return;
		cErr = null;
		try {
			const created = await apiFetch<TrustMarkIssuer>('POST', '/trust-marks/issuers', { body: { issuer: entity } });
			cNewIssuer = '';
			await load();
			cIssuerIds = [...cIssuerIds, created.id];
		} catch (e) {
			cErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
		}
	}

	async function create(): Promise<void> {
		cErr = null;
		if (!cType.trim()) {
			cErr = 'Trust mark type is required';
			return;
		}
		// If creating a new owner, POST it first (with optional description) to
		// obtain its id, then link it to the type.
		let ownerBody: Record<string, unknown> | undefined;
		if (cOwnerMode === 'existing' && cOwnerId !== null) {
			ownerBody = { owner_id: cOwnerId };
		} else if (cOwnerMode === 'new') {
			let jwks: unknown;
			try {
				if (!cNewOwnerJwks.trim()) throw new Error('Owner JWKS is required');
				jwks = JSON.parse(cNewOwnerJwks);
				if (jwks === null || typeof jwks !== 'object' || Array.isArray(jwks)) throw new Error('JWKS must be an object like {"keys":[…]}, not a bare value');
			} catch (e) {
				cErr = e instanceof Error ? `Owner JWKS: ${e.message}` : String(e);
				return;
			}
			if (!cNewOwnerEntity.trim()) {
				cErr = 'Owner entity ID is required';
				return;
			}
			busy = true;
			try {
				const created = await apiFetch<TrustMarkOwner>('POST', '/trust-marks/owners', {
					body: { entity_id: cNewOwnerEntity.trim(), jwks }
				});
				if (cNewOwnerDesc.trim()) {
					await apiFetch<TrustMarkOwner>('PATCH', `/trust-marks/owners/${created.id}`, {
						body: { description: cNewOwnerDesc.trim() }
					});
				}
				ownerBody = { owner_id: created.id };
			} catch (e2) {
				busy = false;
				cErr = e2 instanceof ApiError ? `${e2.code} — ${e2.description ?? ''}`.trim() : String(e2);
				return;
			}
		}

		const payload: Record<string, unknown> = { trust_mark_type: cType.trim() };
		if (cDesc.trim()) payload.description = cDesc.trim();
		if (cIssuerIds.length) payload.trust_mark_issuers = cIssuerIds.map((id) => ({ issuer_id: id }));
		if (ownerBody) payload.trust_mark_owner = ownerBody;

		busy = true;
		try {
			await apiFetch<TrustMarkType>('POST', '/trust-marks/types', { body: payload });
			creating = false;
			load();
		} catch (e) {
			cErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
		} finally {
			busy = false;
		}
	}

	// ------- edit (PatchTrustMarkType) -------
	let eDescription = $state('');
	let eIssuers = $state<(string | number)[]>([]);
	let eOwner = $state<string | number | null>(null);
	let eNewIssuer = $state('');
	let eErr = $state<string | null>(null);

	function openEdit(t: TrustMarkType): void {
		editing = t;
		eDescription = t.description ?? '';
		eIssuers = (t.trust_mark_issuers ?? []).map((i) =>
			typeof i === 'object' && i !== null ? (i as TrustMarkIssuer).id : (i as string | number)
		);
		const owner = t.trust_mark_owner;
		eOwner = owner === undefined || owner === null ? null : typeof owner === 'object' ? (owner as TrustMarkOwner).id : owner;
		eNewIssuer = '';
		eErr = null;
	}

	async function addIssuerHere(): Promise<void> {
		const entity = eNewIssuer.trim();
		if (!entity || !editing) return;
		eErr = null;
		try {
			const created = await apiFetch<TrustMarkIssuer>('POST', '/trust-marks/issuers', { body: { issuer: entity } });
			eNewIssuer = '';
			await load();
			const id = created.id;
			eIssuers = [...eIssuers, id];
		} catch (e) {
			eErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
		}
	}

	async function update(): Promise<void> {
		if (!editing) return;
		eErr = null;
		// PATCH trust_mark_issuers expects AddTrustMarkIssuer objects and
		// trust_mark_owner an AddTrustMarkOwner object; an empty selection maps
		// to omitting the field (relations are replaced only when non-empty).
		const payload: Record<string, unknown> = {};
		if (eDescription.trim()) payload.description = eDescription.trim();
		if (eIssuers.length) payload.trust_mark_issuers = eIssuers.map((id) => ({ issuer_id: id }));
		// Always send the owner so an explicit "— none —" clears it (null) and a
		// selection links it; the backend clears on null and ignores it on the
		// previous contract, so this degrades safely.
		payload.trust_mark_owner =
			typeof eOwner === 'string' || typeof eOwner === 'number' ? { owner_id: eOwner } : null;
		busy = true;
		try {
			await apiFetch<TrustMarkType>('PATCH', `/trust-marks/types/${editing.id}`, { body: payload });
			editing = null;
			load();
		} catch (e) {
			eErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : String(e);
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
			<button class="btn btn-accent btn-sm" onclick={openCreate}>+ Add type</button>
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
		onRowClick={(r) => openEdit(r as TrustMarkType)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'owner'}
				{@const own = (r as TrustMarkType).trust_mark_owner}
				{#if own !== undefined && own !== null}
					<span class="mono">{typeof own === 'object' ? (own as TrustMarkOwner).entity_id ?? own.id : own}</span>
				{:else}
					<span class="muted">—</span>
				{/if}
			{:else if c.key === 'issuers'}
				{((r as TrustMarkType).trust_mark_issuers?.length ?? 0) === 0 ? '*' : (r as TrustMarkType).trust_mark_issuers?.length}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal modal-wide">
				<div class="modal-head">
					<h2>{creating ? 'Add trust mark type' : `Edit type ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>

				{#if creating}
					<form class="form" onsubmit={(e) => { e.preventDefault(); create(); }}>
						<label class="field">
							<span class="lbl">Trust mark type *</span>
							<input class="input mono" placeholder="https://example.org/trust-marks/op" bind:value={cType} />
						</label>
						<label class="field">
							<span class="lbl">Description</span>
							<input class="input" placeholder="optional" bind:value={cDesc} />
						</label>

						<div class="field">
							<span class="lbl">Authorized issuers</span>
							<IdChecklist options={issuerOptions} value={cIssuerIds} onchange={(ids) => (cIssuerIds = ids)} />
							<div class="row-cell newissuer">
								<input class="input mono" placeholder="new issuer entity ID…" bind:value={cNewIssuer} />
								<button type="button" class="btn btn-sm" onclick={addIssuerCreate}>+ add</button>
							</div>
						</div>

						<div class="field">
							<span class="lbl">Owner</span>
							<div class="seg" role="group" aria-label="Owner mode">
								{#each [['none', 'None'], ['existing', 'Link existing'], ['new', 'Create new']] as [v, lbl] (v)}
									<button type="button" class="seg-btn" class:active={cOwnerMode === v} onclick={() => (cOwnerMode = v as typeof cOwnerMode)}>{lbl}</button>
								{/each}
							</div>
							{#if cOwnerMode === 'existing'}
								<IdRadioList options={ownerOptions} value={cOwnerId} onchange={(id) => (cOwnerId = id)} allowNone />
							{:else if cOwnerMode === 'new'}
								<div class="subgrid">
									<label class="field">
										<span class="lbl">Owner entity ID *</span>
										<input class="input mono" placeholder="https://owner.example.org" bind:value={cNewOwnerEntity} />
									</label>
									<label class="field">
										<span class="lbl">Description</span>
										<input class="input" placeholder="optional" bind:value={cNewOwnerDesc} />
									</label>
									<label class="field">
										<span class="lbl">JWKS</span>
										<textarea class="textarea mono" rows={4} placeholder={JWKS_HINT} bind:value={cNewOwnerJwks}></textarea>
									</label>
								</div>
							{/if}
						</div>

						{#if cErr}<div class="err">{cErr}</div>{/if}
						<div class="actions">
							<button type="button" class="btn" onclick={() => (creating = false)}>Cancel</button>
							<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}Create</button>
						</div>
					</form>
				{:else if editing}
					<form class="form" onsubmit={(e) => { e.preventDefault(); update(); }}>
						<label class="field">
							<span class="lbl">Type</span>
							<input class="input mono" value={editing.trust_mark_type} disabled />
						</label>
						<label class="field">
							<span class="lbl">Description</span>
							<input class="input" placeholder="optional" bind:value={eDescription} />
						</label>
						<div class="field">
							<span class="lbl">Authorized issuers</span>
							<IdChecklist options={issuerOptions} value={eIssuers} onchange={(ids) => (eIssuers = ids)} />
							<div class="row-cell newissuer">
								<input class="input mono" placeholder="new issuer entity ID…" bind:value={eNewIssuer} />
								<button type="button" class="btn btn-sm" onclick={addIssuerHere}>+ add</button>
							</div>
						</div>
						<div class="field">
							<span class="lbl">Owner</span>
							<IdRadioList options={ownerOptions} value={eOwner} onchange={(id) => (eOwner = id)} allowNone />
							<p class="muted hint">Pick the owner, or "— none —" to clear it.</p>
						</div>
						{#if eErr}<div class="err">{eErr}</div>{/if}
						<div class="actions">
							<button type="button" class="btn" onclick={() => (editing = null)}>Cancel</button>
							<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}Update</button>
						</div>
					</form>
					<hr />
					<ConfirmAction label="Delete this type" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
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
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.row-cell {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 6px;
	}
	.row-cell .input {
		flex: 1;
		min-width: 0;
	}
	.newissuer {
		margin-top: var(--sp-2);
	}
	.seg {
		display: inline-flex;
		margin-bottom: var(--sp-2);
	}
	.seg-btn {
		padding: 3px 10px;
		font-size: 12px;
		border: 1px solid var(--border);
		background: transparent;
		color: var(--fg);
		cursor: pointer;
	}
	.seg-btn:first-child { border-radius: var(--r-sm) 0 0 var(--r-sm); }
	.seg-btn:last-child { border-radius: 0 var(--r-sm) var(--r-sm) 0; }
	.seg-btn.active {
		background: var(--accent);
		border-color: var(--accent);
		color: #0d1117;
	}
	.subgrid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-3);
	}
	.subgrid .textarea {
		grid-column: 1 / -1;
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
