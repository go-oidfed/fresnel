<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import type { AuthorityHint } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	type JwksSyncMode = 'none' | 'push' | 'trigger';

	function fmtErr(e: unknown): string {
		return e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : e instanceof Error ? e.message : String(e);
	}

	let rows = $state<AuthorityHint[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<AuthorityHint | null>(null);
	let busy = $state(false);

	// bespoke form state
	let fEntityId = $state('');
	let fDescription = $state('');
	let fJwksEnabled = $state(false);
	let fMode = $state<JwksSyncMode>('trigger');
	let fJwtLifetime = $state('');
	let fTimeout = $state('');
	/** Headers as key→value pairs; serialized to a JSON object on submit. */
	let fHeaders = $state<[string, string][]>([]);
	let fError = $state<string | null>(null);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<AuthorityHint[]>('GET', '/authorities');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	function openCreate(): void {
		creating = true;
		editing = null;
		fEntityId = '';
		fDescription = '';
		fJwksEnabled = false;
		fMode = 'trigger';
		fJwtLifetime = '';
		fTimeout = '';
		fHeaders = [];
		fError = null;
	}

	function openEdit(h: AuthorityHint): void {
		editing = h;
		creating = false;
		fEntityId = h.entity_id;
		fDescription = h.description ?? '';
		const s = h.jwks_sync;
		fJwksEnabled = !!s;
		fMode = (s?.mode as JwksSyncMode) ?? 'trigger';
		fJwtLifetime = s?.jwt_lifetime ? String(s.jwt_lifetime) : '';
		fTimeout = s?.timeout ? String(s.timeout) : '';
		fHeaders = s?.headers ? Object.entries(s.headers) : [];
		fError = null;
	}

	function buildJwksSync(): Record<string, unknown> | null {
		if (!fJwksEnabled) return null;
		const conf: Record<string, unknown> = { mode: fMode };
		if (fMode === 'push' && fJwtLifetime.trim() !== '') {
			const n = Number(fJwtLifetime);
			if (!Number.isFinite(n) || n < 0) throw new Error('Push JWT lifetime must be a non-negative number of seconds.');
			conf.jwt_lifetime = n;
		}
		if (fTimeout.trim() !== '') {
			const n = Number(fTimeout);
			if (!Number.isFinite(n) || n < 0) throw new Error('Sync timeout must be a non-negative number of seconds.');
			conf.timeout = n;
		}
		if (fHeaders.some(([k, v]) => k.trim() !== '')) {
			const headers: Record<string, string> = {};
			for (const [k, v] of fHeaders) {
				if (k.trim() !== '') headers[k.trim()] = v.trim();
			}
			conf.headers = headers;
		}
		if (Object.keys(conf).length === 1) {
			// Only mode: drop the whole config (mode alone is meaningless when not sending).
			return null;
		}
		return conf;
	}

	async function submit(): Promise<void> {
		const entityId = fEntityId.trim();
		if (!entityId) {
			fError = 'Entity ID is required.';
			return;
		}
		let jwksSync: Record<string, unknown> | null;
		try {
			jwksSync = fJwksEnabled ? buildJwksSync() : null;
		} catch (e) {
			fError = e instanceof Error ? e.message : String(e);
			return;
		}
		busy = true;
		fError = null;
		try {
			const payload: Record<string, unknown> = {};
			if (editing) {
				if (entityId !== editing.entity_id) payload.entity_id = entityId; // PATCH rename (409 on collision)
				if (fDescription !== (editing.description ?? '')) payload.description = fDescription;
				if (editing.jwks_sync && !fJwksEnabled) {
					payload.jwks_sync = null; // clear
				} else if (fJwksEnabled && jwksSync) {
					payload.jwks_sync = jwksSync;
				}
				await apiFetch<AuthorityHint>('PATCH', `/authorities/${editing.id}`, { body: payload });
				editing = null;
			} else {
				payload.entity_id = entityId;
				if (fDescription.trim()) payload.description = fDescription;
				if (fJwksEnabled && jwksSync) payload.jwks_sync = jwksSync;
				await apiFetch<AuthorityHint>('POST', '/authorities', { body: payload });
				creating = false;
			}
			load();
		} catch (e) {
			fError = fmtErr(e);
		} finally {
			busy = false;
		}
	}

	async function del(h: AuthorityHint | null): Promise<void> {
		if (!h) return;
		await apiFetch<void>('DELETE', `/authorities/${h.id}`);
		editing = null;
		load();
	}

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Authorities</h1>
		<p class="muted page-desc">Manage this entity's authorities (superiors) and how each one's keys are fetched and synced.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={openCreate}>+ Add authority hint</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No authority hints configured."
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'entity_id', label: 'Entity ID' },
			{ key: 'description', label: 'Description' },
			{ key: 'jwks_sync', label: 'JWKS sync' }
		]}
		onRowClick={(r) => openEdit(r as AuthorityHint)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'jwks_sync'}
				{#if (r as AuthorityHint).jwks_sync}
					<span class="mono">{(r as AuthorityHint).jwks_sync?.mode ?? '—'}</span>
				{:else}
					<span class="muted">none</span>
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
					<h2>{creating ? 'Add Authority Hint' : `Edit Authority Hint ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>

				<div class="form">
					<div class="grid">
						<label class="field">
							<span class="lbl" title="Entity identifier of the authority (superior) as an https URL.">Entity ID<span class="req">*</span> ⓘ</span>
							<input class="input" placeholder="https://authority.example.org" bind:value={fEntityId} />
						</label>
						<label class="field">
							<span class="lbl" title="Optional free-text description of this authority.">Description ⓘ</span>
							<input class="input" placeholder="Description (optional)" bind:value={fDescription} />
						</label>

						<div class="field full-opt">
							<span class="lbl" title="Notify this authority (superior) when this instance's federation keys rotate.">Enable JWKS sync ⓘ</span>
							<span class="boolrow">
								<input class="checkbox" type="checkbox" bind:checked={fJwksEnabled} />
							</span>
						</div>

						{#if fJwksEnabled}
							<div class="field full-opt">
								<span class="lbl" title="How to notify the superior when this instance rotates its federation keys.">Mode<span class="req">*</span> ⓘ</span>
								<select class="select" bind:value={fMode}>
									<option value="">— select —</option>
									<option value="push">push — POST a signed JWK Set to the superior</option>
									<option value="trigger">trigger — POST this entity_id to the superior (private_key_jwt)</option>
									<option value="none">none</option>
								</select>
							</div>
							{#if fMode === 'push'}
								<label class="field">
									<span class="lbl" title="Lifetime (seconds) of the signed JWKS JWT in push mode. Default 600.">Push JWT lifetime (s) ⓘ</span>
									<input class="input" type="number" placeholder="600" bind:value={fJwtLifetime} />
								</label>
							{/if}
							{#if fMode !== 'none'}
								<label class="field">
									<span class="lbl" title="HTTP client timeout (seconds) for the sync request. Default 20.">Timeout (s) ⓘ</span>
									<input class="input" type="number" placeholder="20" bind:value={fTimeout} />
								</label>
								<div class="field">
									<span class="lbl" title="Additional HTTP headers set on the sync request.">Headers ⓘ</span>
									<div class="hdr-list">
										{#each fHeaders as pair, i (i)}
											<div class="hdr-row">
												<input
													class="input mono"
													placeholder="Header name"
													value={pair[0]}
													onchange={(e) => { fHeaders[i] = [(e.currentTarget as HTMLInputElement).value, pair[1]]; fHeaders = fHeaders; }}
												/>
												<input
													class="input mono"
													placeholder="Value"
													value={pair[1]}
													onchange={(e) => { fHeaders[i] = [pair[0], (e.currentTarget as HTMLInputElement).value]; fHeaders = fHeaders; }}
												/>
												<button class="btn btn-ghost btn-sm" type="button" title="Remove header" onclick={() => { fHeaders = fHeaders.filter((_, j) => j !== i); }}>×</button>
											</div>
										{/each}
									</div>
									<button class="btn btn-sm btn-ghost add-hdr" type="button" onclick={() => (fHeaders = [...fHeaders, ['', '']])}>+ Add header</button>
								</div>
							{/if}
						{/if}
					</div>
					{#if fError}<div class="ferr">{fError}</div>{/if}
					<div class="actions">
						<button class="btn" onclick={() => ((creating = false), (editing = null))} disabled={busy}>Cancel</button>
						<button class="btn btn-accent" onclick={submit} disabled={busy}>
							{#if busy}<span class="spinner"></span>{/if}
							{creating ? 'Create' : 'Update'}
						</button>
					</div>
				</div>

				{#if editing}
					<hr />
					<ConfirmAction label="Delete this authority hint" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: var(--sp-4);
		align-items: start;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: var(--sp-1);
	}
	.lbl {
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--sp-2);
		margin-top: var(--sp-4);
	}
	.ferr {
		color: var(--error);
		font-size: 12px;
		font-family: var(--mono);
		margin-top: var(--sp-3);
	}
	.full-opt {
		grid-column: 1 / -1;
	}
	.hdr-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.hdr-row {
		display: grid;
		grid-template-columns: 1fr 1fr auto;
		gap: 8px;
		align-items: center;
	}
	.add-hdr {
		align-self: flex-start;
		margin-top: var(--sp-1);
	}
</style>
