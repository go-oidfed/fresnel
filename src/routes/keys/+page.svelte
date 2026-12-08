<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import { hasFeature } from '$lib/api/info.svelte';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import KmsRotation from '$lib/components/KmsRotation.svelte';
	import JsonBlock from '$lib/components/JsonBlock.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { KMSInfo, PublicKeyEntry } from '$lib/api/types';
	import { SIGNATURE_ALGORITHMS } from '$lib/api/types';

	let keys = $state<PublicKeyEntry[]>([]);
	let kmsLoaded = $state(false);
	let kmsInfo = $state<KMSInfo | null>(null);
	let published = $state<unknown | null>(null);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let rotating = $state<PublicKeyEntry | null>(null);
	let editing = $state<PublicKeyEntry | null>(null);
	let busy = $state(false);
	let msg = $state<string | null>(null);
	let revokeChk = $state(false);

	const canKms = $derived(hasFeature('kms'));
	const canRotate = $derived(hasFeature('kms_rotation'));

	async function loadAll(): Promise<void> {
		loading = true;
		error = null;
		msg = null;
		try {
			keys = await apiFetch<PublicKeyEntry[]>('GET', '/keys');
			if (canKms && !kmsLoaded) {
				const [infoRes, pub] = await Promise.all([
					apiFetch<KMSInfo>('GET', '/kms'),
					apiFetch<unknown>('GET', '/entity-configuration/jwks')
				]);
				kmsInfo = infoRes;
				published = pub;
				kmsLoaded = true;
			}
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	// Re-run once capability discovery lands: at mount /info may not be loaded
	// yet, so the kms branch would be skipped.
	$effect(() => {
		void canKms;
		loadAll();
	});

	async function addKey(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<PublicKeyEntry>('POST', '/keys', { body: payload });
			creating = false;
			loadAll();
		} finally {
			busy = false;
		}
	}

	async function doRotate(payload: Record<string, unknown>): Promise<void> {
		if (!rotating) return;
		busy = true;
		try {
			await apiFetch<PublicKeyEntry>('POST', `/keys/${encodeURIComponent(rotating.kid)}`, { body: payload });
			rotating = null;
			loadAll();
		} finally {
			busy = false;
		}
	}

	async function updateMeta(payload: Record<string, unknown>): Promise<void> {
		if (!editing) return;
		busy = true;
		try {
			await apiFetch<PublicKeyEntry>('PUT', `/keys/${encodeURIComponent(editing.kid)}`, { body: payload });
			editing = null;
			loadAll();
		} finally {
			busy = false;
		}
	}

	async function delKey(k: PublicKeyEntry | null, revoke: boolean, reason: string): Promise<void> {
		if (!k) return;
		msg = null;
		await apiFetch<void>('DELETE', `/keys/${encodeURIComponent(k.kid)}`, {
			query: { revoke: revoke || undefined, reason: reason || undefined }
		});
		editing = null;
		loadAll();
	}

	async function changeAlg(e: Event): Promise<void> {
		const alg = (e.currentTarget as HTMLSelectElement).value;
		if (!alg) return;
		error = null;
		try {
			kmsInfo = await apiFetch<KMSInfo>('PUT', '/kms/alg', { body: alg, contentType: 'text/plain' });
		} catch (err) {
			error = err instanceof ApiError ? err : new ApiError(0, { error: 'error', error_description: String(err) });
		}
	}

	async function changeRsaLen(e: Event): Promise<void> {
		const v = Number((e.currentTarget as HTMLInputElement).value);
		if (!v) return;
		error = null;
		try {
			kmsInfo = await apiFetch<KMSInfo>('PUT', '/kms/rsa-key-len', { body: String(v), contentType: 'text/plain' });
		} catch (err) {
			error = err instanceof ApiError ? err : new ApiError(0, { error: 'error', error_description: String(err) });
		}
	}

	const ADD_FIELDS: FieldConfig[] = [
		{ name: 'key', label: 'JWK (JSON)', type: 'json', required: true, rows: 8, jsonHint: '{"kty":"EC","crv":"P-256","kid":"…","x":"…","y":"…"}' },
		{ name: 'iat', label: 'iat (unix s)', type: 'number' },
		{ name: 'nbf', label: 'nbf (unix s)', type: 'number' },
		{ name: 'exp', label: 'exp (unix s)', type: 'number' }
	];
	const ROTATE_FIELDS: FieldConfig[] = [
		{ name: 'key', label: 'New JWK (JSON)', type: 'json', required: true, rows: 8 },
		{ name: 'old_key_exp', label: 'Old key exp (unix s)', type: 'number' }
	];
	const META_FIELDS: FieldConfig[] = [{ name: 'exp', label: 'exp (unix s, null = none)', type: 'number', nullable: true }];

	function fmtTs(v: number | null | undefined): string {
		if (v === null || v === undefined) return '—';
		return new Date(v * 1000).toISOString().slice(0, 19).replace('T', ' ');
	}

</script>

<div class="page">
	<div class="page-header">
		<h1>Keys</h1>
		<p class="muted page-desc">Manage this entity's signing keys used for entity configurations and statements.</p>
		<div class="page-actions">
			{#if msg}<span class="ok">{msg}</span>{/if}
			<button class="btn btn-sm" onclick={loadAll} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add public key</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		rows={keys}
		rowKey="kid"
		empty="No API-managed public keys."
		columns={[
			{ key: 'kid', label: 'Kid' },
			{ key: 'algorithm', label: 'Alg' },
			{ key: 'iat', label: 'Issued' },
			{ key: 'nbf', label: 'Not before' },
			{ key: 'exp', label: 'Expires' },
			{ key: 'revoked_at', label: 'Revoked' },
			{ key: '_actions', label: '' }
		]}
		onRowClick={(r) => (editing = r as PublicKeyEntry)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'kid'}
				<span class="mono">{((r as PublicKeyEntry).kid)}</span>
			{:else if c.key === 'algorithm'}
				<span class="mono">{((r as PublicKeyEntry).key as Record<string, unknown>)?.alg ?? '—'}</span>
			{:else if c.key === 'iat' || c.key === 'nbf' || c.key === 'exp' || c.key === 'revoked_at'}
				<span class="mono">{fmtTs((r as PublicKeyEntry)[c.key] as number | null | undefined)}</span>
			{:else if c.key === '_actions'}
				<button
					class="btn btn-ghost btn-sm"
					onclick={(e) => {
						e.stopPropagation();
						rotating = r as PublicKeyEntry;
					}}
				>
					rotate
				</button>
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if canKms}
		<div class="card">
			<h2>KMS</h2>
			{#if kmsInfo}
				<dl class="dl">
					<dt>KMS</dt>
					<dd class="kv-value">{kmsInfo.kms}</dd>
					<dt>Signature algorithm</dt>
					<dd>
						<select class="select kmsalg" value={kmsInfo.alg} onchange={changeAlg}>
							{#each SIGNATURE_ALGORITHMS as a (a)}
								<option value={a}>{a}</option>
							{/each}
						</select>
						{#if kmsInfo.pending_alg}
							<span class="muted">pending: {kmsInfo.pending_alg}
								{#if kmsInfo.alg_change_at} at {fmtTs(kmsInfo.alg_change_at)}{/if}
							</span>
						{/if}
					</dd>
					<dt>RSA key length</dt>
					<dd>
						<input class="input rsalen" type="number" value={kmsInfo.rsa_key_len} onchange={changeRsaLen} />
					</dd>
				</dl>
			{:else}
				<div class="empty">KMS info could not be loaded.</div>
			{/if}
		</div>

		{#if canRotate}
			<KmsRotation />
		{/if}
	{/if}

	<div class="card">
		<h2>Published JWKS</h2>
		{#if published}
			<JsonBlock value={published} />
		{:else}
			<div class="empty">Not loaded.</div>
		{/if}
	</div>

	{#if creating || rotating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>
						{creating ? 'Add Public Key' : rotating ? `Rotate Key ${rotating?.kid}` : `Edit Key ${editing?.kid}`}
					</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (rotating = null), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm config={{ fields: ADD_FIELDS }} value={{}} submitLabel="Add" submitting={busy} onSubmit={addKey} onCancel={() => (creating = false)} />
				{:else if rotating}
					<RecordForm config={{ fields: ROTATE_FIELDS }} value={{}} submitLabel="Rotate" submitting={busy} onSubmit={doRotate} onCancel={() => (rotating = null)} />
				{:else if editing}
					<RecordForm config={{ fields: META_FIELDS }} value={editing} submitLabel="Update" submitting={busy} onSubmit={updateMeta} onCancel={() => (editing = null)} />
					<hr />
					<div class="delrow">
						<label class="revoke">
							<input class="checkbox" type="checkbox" bind:checked={revokeChk} />
							Revoke instead of hard delete
						</label>
						<ConfirmAction label="Delete key" onConfirm={() => delKey(editing, revokeChk, '')} busy={busy} icon="🗑" />
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.ok {
		color: var(--success);
		font-size: 12.5px;
	}
	.kmsalg {
		width: 200px;
	}
	.rsalen {
		width: 130px;
	}
	.delrow {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		margin-top: var(--sp-4);
		flex-wrap: wrap;
	}
	.revoke {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
</style>
