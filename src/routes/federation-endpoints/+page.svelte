<script lang="ts">
	import { onMount } from 'svelte';
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import EntityCheckerEditor from '$lib/components/EntityCheckerEditor.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { FederationEndpoint, TrustAnchor, EndpointType } from '$lib/api/types';
	import { ENDPOINT_TYPES } from '$lib/api/types';

	let rows = $state<FederationEndpoint[]>([]);
	let tas = $state<TrustAnchor[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<FederationEndpoint | null>(null);
	let busy = $state(false);

	// bespoke create/edit form state
	let fType = $state('');
	let fPath = $state('');
	let fUrl = $state('');
	let fAuth = $state(false);
	let fAnchors = $state<string[]>([]);
	let fConfig = $state('');
	let fConfigShow = $state(false);
	let fError = $state<string | null>(null);

	// "New trust anchor" inline modal (RecordForm, same fields as Trust Anchors)
	let taCreating = $state(false);

	const allEnabled = $derived(ENDPOINT_TYPES.every((t) => rows.some((r) => r.type === t)));
	const availableTypes = $derived(ENDPOINT_TYPES.filter((t) => !rows.some((r) => r.type === t)));
	const hasStructuredCfg = $derived(['resolve', 'enroll', 'entity_collection'].includes(fType));

	// ---- structured config helpers (operate on the fConfig JSON blob) ----
	function cfgObj(): Record<string, unknown> {
		const t = fConfig.trim();
		if (!t) return {};
		try {
			return JSON.parse(t) as Record<string, unknown>;
		} catch {
			return {};
		}
	}
	function cfgGet(key: string): unknown {
		return cfgObj()[key];
	}
	function cfgSet(key: string, v: unknown): void {
		const o = cfgObj();
		if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) delete o[key];
		else o[key] = v;
		fConfig = Object.keys(o).length === 0 ? '' : JSON.stringify(o, null, 2);
	}
	// proactive_resolver sub-field accessors
	function prGet(key: string): unknown {
		const pr = cfgGet('proactive_resolver') as Record<string, unknown> | undefined;
		return pr?.[key];
	}
	function prSet(key: string, v: unknown): void {
		const pr = (cfgGet('proactive_resolver') as Record<string, unknown> | undefined) ?? { enabled: true };
		if (v === undefined || v === '') delete pr[key];
		else pr[key] = v;
		cfgSet('proactive_resolver', Object.keys(pr).length === 0 ? undefined : pr);
	}
	const secToText = (v: unknown) => {
		const s = Number(v);
		if (!Number.isFinite(s) || s <= 0) return '';
		const u: [number, string][] = [[604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']];
		for (const [d, sfx] of u) if (s >= d && s % d === 0) return `${Math.floor(s / d)}${sfx}`;
		return `${s}s`;
	};
	const textToSec = (t: string): number | undefined => {
		const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?$/.exec(t.trim());
		if (!m) return undefined;
		const mult: Record<string, number> = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
		return Math.round(parseFloat(m[1]) * mult[m[2] || 's']);
	};

	// resolve: explicit UI state for the conditional allowed-TA options
	let rLimitOn = $state(false);
	let rEcOn = $state(false);
	let rAuthOn = $state(false);
	let ecLimitOn = $state(false);
	let ecAuthOn = $state(false);
	const rTaSel = $derived((cfgGet('allowed_trust_anchors') as string[] | undefined) ?? []);
	const ecTaSel = $derived((cfgGet('allowed_trust_anchors') as string[] | undefined) ?? []);
	const rProactive = $derived((cfgGet('proactive_resolver') as { enabled?: unknown } | undefined)?.enabled === true);

	// enroll: entity checker editor value
	const enrollChecker = $derived({
		type: (cfgGet('checker_type') as string | undefined) ?? 'none',
		config: cfgGet('checker_config')
	});
	function enrollOnchange(v: { type: string; config?: unknown }): void {
		cfgSet('checker_type', v.type);
		if (v.config === undefined) cfgSet('checker_config', undefined);
		else cfgSet('checker_config', v.config);
	}

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			const [eps, anchors] = await Promise.all([
				apiFetch<FederationEndpoint[]>('GET', '/federation-endpoints'),
				apiFetch<TrustAnchor[]>('GET', '/trust-anchors')
			]);
			rows = eps;
			tas = anchors;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	function openCreate(): void {
		creating = true;
		editing = null;
		fType = '';
		fPath = '';
		fUrl = '';
		fAuth = false;
		fAnchors = [];
		fConfig = '';
		fConfigShow = false;
		fError = null;
		rLimitOn = false;
		rEcOn = false;
		rAuthOn = false;
		ecLimitOn = false;
		ecAuthOn = false;
	}

	function openEdit(e: FederationEndpoint): void {
		editing = e;
		creating = false;
		fType = e.type;
		fPath = e.path ?? '';
		fUrl = e.url ?? '';
		fAuth = !!e.auth_enabled;
		fAnchors = [...(e.auth_trust_anchors ?? [])];
		fConfig = e.config ?? '';
		fConfigShow = false;
		fError = null;
		const cfg = (() => {
			try {
				return fConfig.trim() ? (JSON.parse(fConfig) as Record<string, unknown>) : {};
			} catch {
				return {};
			}
		})();
		const arr = cfg.allowed_trust_anchors;
		rEcOn = cfg.use_entity_collection_allowed_trust_anchors === true;
		rLimitOn = rEcOn || (Array.isArray(arr) && (arr as unknown[]).length > 0);
		rAuthOn = rLimitOn && !rEcOn && !Array.isArray(arr);
		ecLimitOn = Array.isArray(arr) && (arr as unknown[]).length > 0;
		ecAuthOn = false; // cannot be reliably inferred from stored config
	}

	/** Copy the endpoint's auth trust anchors into the config's allowed list. */
	function mergeAllowedTAs(config: string | undefined, tas: string[]): string | undefined {
		const o: Record<string, unknown> = (() => {
			if (!config?.trim()) return {};
			try {
				return JSON.parse(config) as Record<string, unknown>;
			} catch {
				return {};
			}
		})();
		if (tas.length === 0) delete o.allowed_trust_anchors;
		else o.allowed_trust_anchors = [...tas];
		return Object.keys(o).length === 0 ? undefined : JSON.stringify(o);
	}

	function toggleAnchor(list: string[], id: string): string[] {
		return list.includes(id) ? list.filter((a) => a !== id) : [...list, id];
	}

	/** Validate and assemble the endpoint payload; throws on error (shown in-form). */
	function buildPayload(): Record<string, unknown> {
		const path = fPath.trim();
		const url = fUrl.trim();
		if (!path && !url) throw new Error('Provide an internal path or an external URL.');
		if (!fType) throw new Error('Select an endpoint type.');
		if (fAuth && fAnchors.length === 0) throw new Error('Select at least one auth trust anchor, or disable auth.');
		const config = fConfig.trim();
		if (config) {
			try {
				JSON.parse(config);
			} catch {
				throw new Error('Config must be valid JSON.');
			}
		}
		const payload: Record<string, unknown> = { type: fType, auth_enabled: fAuth, auth_trust_anchors: fAnchors };
		if (path) payload.path = path;
		if (url) payload.url = url;
		if (config) payload.config = config;
		return payload;
	}

	async function submit(): Promise<void> {
		let payload: Record<string, unknown>;
		try {
			payload = buildPayload();
		} catch (e) {
			fError = e instanceof Error ? e.message : String(e);
			return;
		}
		// "Use auth trust anchors": copy the endpoint's auth TAs into the allowed-TA list.
		if ((fType === 'resolve' && rAuthOn) || (fType === 'entity_collection' && ecAuthOn)) {
			payload.config = mergeAllowedTAs(payload.config as string | undefined, fAnchors) ?? '';
			if (!payload.config) delete payload.config;
		}
		busy = true;
		fError = null;
		try {
			if (editing) {
				await apiFetch<FederationEndpoint>('PATCH', `/federation-endpoints/${encodeURIComponent(editing.type)}`, { body: payload });
				editing = null;
			} else {
				await apiFetch<FederationEndpoint>('POST', '/federation-endpoints', { body: payload });
				creating = false;
			}
			fConfigShow = false;
			load();
		} catch (e) {
			fError = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	async function del(e: FederationEndpoint | null): Promise<void> {
		if (!e) return;
		await apiFetch<void>('DELETE', `/federation-endpoints/${encodeURIComponent(e.type)}`);
		editing = null;
		load();
	}

	// New trust anchor — same fields as the Trust Anchors "Add" form.
	const TA_FIELDS: FieldConfig[] = [
		{ name: 'entity_id', label: 'Entity ID', required: true, placeholder: 'https://trust-anchor.example.org' },
		{ name: 'jwks', label: 'Initial JWKS (optional)', type: 'json', raw: true, rows: 6, jsonHint: 'keys' },
		{ name: 'enable_jwks_update', label: 'Automatically refresh JWKS', type: 'boolean' },
		{ name: 'key_poll_interval', label: 'Poll interval (0 = derived)', type: 'number', when: { field: 'enable_jwks_update' } }
	];
	async function createAnchor(payload: Record<string, unknown>): Promise<void> {
		await apiFetch<TrustAnchor>('POST', '/trust-anchors', { body: payload });
		taCreating = false;
		tas = await apiFetch<TrustAnchor[]>('GET', '/trust-anchors');
		const id = payload.entity_id as string;
		if (id && !fAnchors.includes(id)) fAnchors = [...fAnchors, id];
	}

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Federation Endpoints</h1>
		<p class="muted page-desc">Configure the federation endpoints this entity exposes and per-endpoint authentication.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={openCreate} disabled={allEnabled} title={allEnabled ? 'All endpoint types are already enabled.' : undefined}>
				+ Add endpoint
			</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="type"
		empty="No federation endpoints configured."
		columns={[
			{ key: 'type', label: 'Type' },
			{ key: 'path', label: 'Path' },
			{ key: 'url', label: 'URL' },
			{ key: 'auth_enabled', label: 'Auth' }
		]}
		onRowClick={(r) => openEdit(r as FederationEndpoint)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'type'}
				<span class="mono">{(r as FederationEndpoint).type}</span>
			{:else if c.key === 'auth_enabled'}
				{(r as FederationEndpoint).auth_enabled ? 'yes' : 'no'}
			{:else}
				<span class="mono">{((r as Record<string, unknown>)[c.key] as string | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add Federation Endpoint' : `Edit Endpoint ${editing?.type ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>

				<div class="form">
					<div class="grid">
						<label class="field">
							<span class="lbl">Endpoint type<span class="req">*</span></span>
							{#if editing}
								<input class="input" value={fType} disabled />
							{:else}
								<select class="select" bind:value={fType}>
									<option value="">— select —</option>
									{#each availableTypes as t (t)}
										<option value={t}>{t}</option>
									{/each}
								</select>
							{/if}
						</label>
						<label class="field">
							<span class="lbl" title="Internal path for the endpoint; leave empty if only an external URL is used.">Internal path ⓘ</span>
							<input class="input" placeholder="/fetch (null = disabled)" bind:value={fPath} />
						</label>
						<label class="field">
							<span class="lbl" title="External URL; auto-derived from the path when left empty.">External URL ⓘ</span>
							<input class="input" placeholder="https://… (auto-derived if empty)" bind:value={fUrl} />
						</label>
						<label class="field">
							<span class="lbl">Auth (private_key_jwt)</span>
							<span class="boolrow">
								<input class="checkbox" type="checkbox" bind:checked={fAuth} />
							</span>
						</label>

						{#if fAuth}
							<div class="field anchors full-opt">
								<span class="lbl">Auth trust anchors<span class="req">*</span></span>
								{#if tas.length === 0}
									<p class="muted">No trust anchors configured yet.</p>
								{:else}
									<div class="ta-list">
										{#each tas as ta (ta.id)}
											<label class="ta-row">
												<input class="checkbox" type="checkbox" checked={fAnchors.includes(ta.entity_id)} onchange={() => (fAnchors = toggleAnchor(fAnchors, ta.entity_id))} />
												<span class="mono">{ta.entity_id}</span>
											</label>
										{/each}
									</div>
								{/if}
								<button class="btn btn-sm btn-ghost newta" type="button" onclick={() => (taCreating = true)}>+ New trust anchor</button>
							</div>
						{/if}

						{#if fType === 'resolve'}
							<div class="field full-opt cfg">
								<span class="lbl">Config (resolve)</span>

								<label class="cfg-row">
									<input class="checkbox" type="checkbox" checked={rLimitOn} onchange={(e) => {
										const on = e.currentTarget.checked;
										rLimitOn = on;
										if (!on) {
											rEcOn = false;
											rAuthOn = false;
											cfgSet('allowed_trust_anchors', undefined);
											cfgSet('use_entity_collection_allowed_trust_anchors', undefined);
										}
									}} />
									<span class="cfg-label" title="Restrict which trust anchors may be resolved; unchecking allows all.">Limit allowed trust anchors ⓘ</span>
								</label>

								{#if rLimitOn}
									<div class="cfg-sub">
										<label class="cfg-row">
											<input class="checkbox" type="checkbox" checked={rEcOn} onchange={(e) => {
												const on = e.currentTarget.checked;
												rEcOn = on;
												cfgSet('use_entity_collection_allowed_trust_anchors', on);
												if (on) {
													rAuthOn = false;
													cfgSet('allowed_trust_anchors', undefined);
												}
											}} />
											<span class="cfg-label" title="Use the allowed-trust-anchor list from the entity collection endpoint instead of an explicit list here.">Use allowed trust anchors from entity collection endpoint ⓘ</span>
										</label>

										{#if !rEcOn}
											{#if fAuth}
												<label class="cfg-row">
													<input class="checkbox" type="checkbox" checked={rAuthOn} onchange={(e) => (rAuthOn = e.currentTarget.checked)} />
													<span class="cfg-label" title="Use the same trust anchors as this endpoint's auth trust anchors; the explicit list below cannot be edited.">Use auth trust anchors ⓘ</span>
												</label>
											{/if}
											<div class="cfg-tas">
												<span class="muted">Allowed trust anchors</span>
												{#if rAuthOn}
													<p class="muted">Using this endpoint's auth trust anchors ({fAnchors.length || 'none'}).</p>
												{:else if tas.length === 0}
													<p class="muted">No trust anchors configured yet.</p>
												{:else}
													<div class="ta-list">
														{#each tas as ta (ta.id)}
															<label class="ta-row">
																<input class="checkbox" type="checkbox" checked={rTaSel.includes(ta.entity_id)} onchange={() => cfgSet('allowed_trust_anchors', toggleAnchor(rTaSel, ta.entity_id))} />
																<span class="mono">{ta.entity_id}</span>
															</label>
														{/each}
													</div>
												{/if}
											</div>
										{/if}
									</div>
								{/if}

								<label class="field">
									<span class="lbl" title="If a resolved trust chain has a remaining lifetime below this grace period, the resolver re-resolves it in the background; the response is still served from cache.">Grace period ⓘ</span>
									<input class="input" placeholder="e.g. 30s, 5m" value={secToText(cfgGet('grace_period_seconds'))} onchange={(e) => { const s = textToSec((e.currentTarget as HTMLInputElement).value); cfgSet('grace_period_seconds', s === undefined ? undefined : s); }} />
								</label>
								<label class="field">
									<span class="lbl" title="Fraction (0.0–1.0) of the elapsed entity-configuration lifetime after which a stale cached response is tolerated before forcing a refresh.">Time-elapsed grace factor ⓘ</span>
									<input class="input" type="number" min="0" max="1" step="0.1" value={(cfgGet('time_elapsed_grace_factor') as number | undefined) ?? ''} onchange={(e) => { const s = (e.currentTarget as HTMLInputElement).value; const n = Number(s); cfgSet('time_elapsed_grace_factor', s === '' || Number.isNaN(n) ? undefined : Math.min(1, Math.max(0, n))); }} />
								</label>

								<label class="cfg-row">
									<input class="checkbox" type="checkbox" checked={rProactive} onchange={(e) => {
										if (e.currentTarget.checked) {
											const pr = (cfgGet('proactive_resolver') as Record<string, unknown> | undefined) ?? {};
											cfgSet('proactive_resolver', { ...pr, enabled: true });
										} else {
											const pr = (cfgGet('proactive_resolver') as Record<string, unknown> | undefined) ?? {};
											// Keep the sub-configuration but mark it disabled.
											cfgSet('proactive_resolver', Object.keys(pr).length ? { ...pr, enabled: false } : undefined);
										}
									}} />
									<span class="cfg-label" title="Proactively resolve and cache entity configurations before they are requested, to cut first-request latency.">Proactive resolver ⓘ</span>
								</label>
								{#if rProactive}
									<div class="cfg-sub">
										<label class="field">
											<span class="lbl" title="Maximum number of concurrent proactive resolves.">Concurrency limit ⓘ</span>
											<input class="input" type="number" min="0" value={(prGet('concurrency_limit') as number | undefined) ?? ''} onchange={(e) => { const s = (e.currentTarget as HTMLInputElement).value; const n = Number(s); prSet('concurrency_limit', s === '' || Number.isNaN(n) ? undefined : n); }} />
										</label>
										<label class="field">
											<span class="lbl" title="Max queued proactive resolve jobs.">Queue size ⓘ</span>
											<input class="input" type="number" min="0" value={(prGet('queue_size') as number | undefined) ?? ''} onchange={(e) => { const s = (e.currentTarget as HTMLInputElement).value; const n = Number(s); prSet('queue_size', s === '' || Number.isNaN(n) ? undefined : n); }} />
										</label>
										<label class="field">
											<span class="lbl" title="Directory where resolved responses are persisted for later replay.">Response storage dir ⓘ</span>
											<input class="input" placeholder="/var/lib/lighthouse/responses" value={(prGet('response_storage_dir') as string | undefined) ?? ''} onchange={(e) => prSet('response_storage_dir', (e.currentTarget as HTMLInputElement).value)} />
										</label>
										<label class="cfg-row">
											<input class="checkbox" type="checkbox" checked={prGet('response_storage_store_json') === true} onchange={(e) => prSet('response_storage_store_json', e.currentTarget.checked)} />
											<span class="cfg-label">Store JSON responses</span>
										</label>
										<label class="cfg-row">
											<input class="checkbox" type="checkbox" checked={prGet('response_storage_store_jwt') === true} onchange={(e) => prSet('response_storage_store_jwt', e.currentTarget.checked)} />
											<span class="cfg-label">Store JWT responses</span>
										</label>
									</div>
								{/if}
							</div>
						{:else if fType === 'enroll'}
							<div class="field full-opt cfg">
								<span class="lbl">Config (enroll) — entity checker</span>
								<EntityCheckerEditor value={enrollChecker} onchange={enrollOnchange} anchors={tas.map((t) => t.entity_id)} />
							</div>
						{:else if fType === 'entity_collection'}
							<div class="field full-opt cfg">
								<span class="lbl">Config (entity collection)</span>
								<label class="cfg-row">
									<input class="checkbox" type="checkbox" checked={ecLimitOn} onchange={(e) => {
										const on = e.currentTarget.checked;
										ecLimitOn = on;
										if (!on) {
											ecAuthOn = false;
											cfgSet('allowed_trust_anchors', undefined);
										}
									}} />
									<span class="cfg-label" title="Restrict which trust anchors are allowed to query the collection; unchecking allows all.">Limit allowed trust anchors ⓘ</span>
								</label>
								{#if ecLimitOn}
									{#if fAuth}
										<label class="cfg-row">
											<input class="checkbox" type="checkbox" checked={ecAuthOn} onchange={(e) => (ecAuthOn = e.currentTarget.checked)} />
											<span class="cfg-label" title="Use the same trust anchors as this endpoint's auth trust anchors; the explicit list is then not edited here.">Use auth trust anchors ⓘ</span>
										</label>
									{/if}
									<div class="cfg-tas">
										<span class="muted">Allowed trust anchors</span>
										{#if ecAuthOn}
											<p class="muted">Using this endpoint's auth trust anchors ({fAnchors.length || 'none'}).</p>
										{:else if tas.length === 0}
											<p class="muted">No trust anchors configured yet.</p>
										{:else}
											<div class="ta-list">
												{#each tas as ta (ta.id)}
													<label class="ta-row">
														<input class="checkbox" type="checkbox" checked={ecTaSel.includes(ta.entity_id)} onchange={() => cfgSet('allowed_trust_anchors', toggleAnchor(ecTaSel, ta.entity_id))} />
														<span class="mono">{ta.entity_id}</span>
													</label>
												{/each}
											</div>
										{/if}
									</div>
								{/if}
								<label class="field">
									<span class="lbl" title="How often the collection is refreshed/republished.">Interval ⓘ</span>
									<input class="input" placeholder="e.g. 10m, 1h" value={secToText(cfgGet('interval_seconds'))} onchange={(e) => { const s = textToSec((e.currentTarget as HTMLInputElement).value); cfgSet('interval_seconds', s === undefined ? undefined : s); }} />
								</label>
								<label class="field">
									<span class="lbl" title="Maximum number of concurrent list requests handled.">Concurrency limit ⓘ</span>
									<input class="input" type="number" min="0" value={(cfgGet('concurrency_limit') as number | undefined) ?? ''} onchange={(e) => { const s = (e.currentTarget as HTMLInputElement).value; const n = Number(s); cfgSet('concurrency_limit', s === '' || Number.isNaN(n) ? undefined : n); }} />
								</label>
								<label class="field">
									<span class="lbl" title="Number of entities returned per page in list responses.">Pagination limit ⓘ</span>
									<input class="input" type="number" min="0" value={(cfgGet('pagination_limit') as number | undefined) ?? ''} onchange={(e) => { const s = (e.currentTarget as HTMLInputElement).value; const n = Number(s); cfgSet('pagination_limit', s === '' || Number.isNaN(n) ? undefined : n); }} />
								</label>
								<label class="cfg-row">
									<input class="checkbox" type="checkbox" checked={cfgGet('disable_delegated_collection') === true} onchange={(e) => cfgSet('disable_delegated_collection', e.currentTarget.checked)} />
									<span class="cfg-label" title="Do not delegate collection to subordinate entity collections; serve only this instance's own collection.">Disable delegated collection ⓘ</span>
								</label>
							</div>
						{:else}
							<div class="field full-opt configwrap">
								<span class="lbl">Additional config (JSON)</span>
								<button class="btn btn-sm btn-ghost" type="button" onclick={() => (fConfigShow = !fConfigShow)}>
									{fConfigShow ? 'Hide config' : 'Show config…'}
								</button>
								{#if fConfigShow}
									<textarea class="textarea" rows={6} placeholder="JSON configuration for this endpoint type" bind:value={fConfig}></textarea>
								{/if}
							</div>
						{/if}

						{#if hasStructuredCfg}
							<div class="field full-opt cfgjson">
								<button class="btn btn-sm btn-ghost" type="button" onclick={() => (fConfigShow = !fConfigShow)}>
									{fConfigShow ? 'Hide config JSON' : 'Edit config as JSON…'}
								</button>
								{#if fConfigShow}
									<textarea class="textarea" rows={8} bind:value={fConfig}></textarea>
								{/if}
							</div>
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
					<ConfirmAction label="Delete this endpoint" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}

	{#if taCreating}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>New Trust Anchor</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => (taCreating = false)}>✕</button>
				</div>
				<RecordForm config={{ fields: TA_FIELDS }} value={{}} submitLabel="Create trust anchor" submitting={busy} onSubmit={createAnchor} onCancel={() => (taCreating = false)} />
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
	.ta-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: 220px;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-2) var(--sp-3);
		background: var(--bg);
	}
	.ta-row {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
	.anchors {
		gap: var(--sp-2);
	}
	.newta {
		align-self: flex-start;
		margin-top: var(--sp-1);
	}
	.cfg {
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-3);
		gap: var(--sp-3);
		background: var(--bg);
	}
	.cfg-sub {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		border-left: 2px solid var(--border);
		padding-left: var(--sp-3);
	}
	.cfg-tas {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.configwrap {
		gap: var(--sp-2);
		margin-top: var(--sp-3);
		padding-top: var(--sp-3);
		border-top: 1px solid var(--border);
	}
	.cfgjson {
		gap: var(--sp-2);
	}
	.cfg-row {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
	.cfg-label {
		font-size: 13px;
	}
</style>
