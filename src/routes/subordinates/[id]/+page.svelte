<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import { hasFeature } from '$lib/api/info.svelte';
	import { SUBORDINATE_TABS } from '$lib/features';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import EntityTypeBadges from '$lib/components/EntityTypeBadges.svelte';
	import KeyValidityBadge from '$lib/components/KeyValidityBadge.svelte';
	import { fmtTs } from '$lib/keyTimes';
	import { METADATA_TYPES } from '$lib/metadata-schema';
	import {
		metadataKeyHints,
		metadataDefaultValueType,
		metadataArrayItemType,
		entityTypedPolicySuggestions,
		entityTypedPolicyKeyHints,
		entityTypedPolicyDefaultValueType,
		entityTypedPolicyArrayItemType
	} from '$lib/editHints';
	import JsonBlock from '$lib/components/JsonBlock.svelte';
	import JsonDocEditor from '$lib/components/JsonDocEditor.svelte';
	import ConstraintsEditor from '$lib/components/ConstraintsEditor.svelte';
	import KvTable from '$lib/components/KvTable.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { EnrollCheckResult, Jwk, Jwks, SubordinateDetails } from '$lib/api/types';
	import { ENTITY_STATUSES } from '$lib/api/types';

	const id = $derived(String(page.params.id));

	let details = $state<SubordinateDetails | null>(null);
	let tab = $state('details');
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			details = await apiFetch<SubordinateDetails>('GET', `/subordinates/${id}`);
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	const tabs = $derived(SUBORDINATE_TABS.filter((t) => hasFeature(t.feature)));

	$effect(() => {
		void id;
		load();
	});

	// ---------- details tab ----------
	let editing = $state(false);
	let claimsJson = $state(false);

	const DETAIL_FIELDS: FieldConfig[] = [
		{ name: 'description', label: 'Description' },
		{ name: 'registered_entity_types', label: 'Registered entity types', type: 'array', placeholder: 'openid_provider, relying_party' },
		{ name: 'enable_jwks_update', label: 'Periodic JWKS refresh', type: 'boolean', helper: 'When enabled, LightHouse refreshes the subordinate JWKS periodically and sets the poll interval below.' },
		{ name: 'jwks_poll_interval', label: 'JWKS poll interval (s, 0 = derived)', type: 'number', when: { field: 'enable_jwks_update' } },
		{ name: 'additional_claims', label: 'Additional claims', type: 'json', rows: 4, nullable: true },
		{ name: 'crit', label: 'Critical claims (crit)', type: 'array', nullable: true }
	];

	async function patchDetails(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<SubordinateDetails>('PATCH', `/subordinates/${id}`, { body: payload });
			editing = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(): Promise<void> {
		await apiFetch<void>('DELETE', `/subordinates/${id}`);
		goto('/subordinates');
	}

	// ---------- status tab ----------
	let newStatus = $state('');
	let casConflict = $state(false);
	let conflictDetail = $state<string | null>(null);
	let statusError = $state<ApiError | null>(null);

	$effect(() => {
		if (details) newStatus = details.status;
	});

	async function changeStatus(): Promise<void> {
		statusError = null;
		casConflict = false;
		busy = true;
		try {
			// Compare-and-swap: include the current status as the precondition so
			// a concurrent status change is detected (409).
			await apiFetch('PUT', `/subordinates/${id}/status`, {
				body: { status: newStatus, expected_status: details?.status }
			});
			load();
		} catch (e) {
			if (e instanceof ApiError && e.status === 409) {
				casConflict = true;
				conflictDetail = e.description ?? null;
				load();
			} else {
				statusError = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
			}
		} finally {
			busy = false;
		}
	}

	// ---------- jwks tab ----------
	let addKeyOpen = $state(false);
	let jwksError = $state<ApiError | null>(null);

	async function addKey(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<Jwks>('POST', `/subordinates/${id}/jwks`, { body: payload });
			addKeyOpen = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function removeKey(kid: string): Promise<void> {
		await apiFetch<Jwks | void>('DELETE', `/subordinates/${id}/jwks/${encodeURIComponent(kid)}`);
		load();
	}

	async function loadJwks(): Promise<Jwks> {
		// The spec has no GET for /jwks; the current keys come from the detail payload.
		return details?.jwks ?? { keys: [] };
	}
	async function saveJwks(method: 'PUT' | 'PATCH', doc: unknown): Promise<Jwks> {
		return apiFetch<Jwks>(method === 'PUT' ? 'PUT' : 'PATCH', `/subordinates/${id}/jwks`, { body: doc });
	}

	// ---------- metadata / metadata-policy / constraints tabs ----------
	async function loadMetadata(): Promise<Record<string, unknown>> {
		// No GET on the /metadata sub-route; metadata comes from the general
		// subordinate payload.
		return (details?.metadata as Record<string, unknown> | undefined) ?? {};
	}
	async function saveMetadata(method: 'PUT' | 'PATCH', doc: unknown): Promise<unknown> {
		return apiFetch(method, `/subordinates/${id}/metadata`, { body: doc });
	}
	async function resetMetadata(): Promise<void> {
		await apiFetch<void>('DELETE', `/subordinates/${id}/metadata`);
	}

	async function loadMetaPolicy(): Promise<Record<string, unknown>> {
		return apiFetch<Record<string, unknown>>('GET', `/subordinates/${id}/metadata-policy`);
	}
	async function saveMetaPolicy(method: 'PUT' | 'PATCH', doc: unknown): Promise<unknown> {
		return apiFetch(method, `/subordinates/${id}/metadata-policy`, { body: doc });
	}
	async function resetMetaPolicy(): Promise<void> {
		await apiFetch<void>('DELETE', `/subordinates/${id}/metadata-policy`);
	}
	async function copyGeneralMetaPolicy(): Promise<void> {
		await apiFetch('POST', `/subordinates/${id}/metadata-policy`);
		load();
	}

	async function loadConstraints(): Promise<Record<string, unknown>> {
		return apiFetch<Record<string, unknown>>('GET', `/subordinates/${id}/constraints`);
	}
	async function saveConstraints(method: 'PUT' | 'PATCH', doc: unknown): Promise<unknown> {
		return apiFetch(method, `/subordinates/${id}/constraints`, { body: doc });
	}
	async function resetConstraints(): Promise<void> {
		await apiFetch<void>('DELETE', `/subordinates/${id}/constraints`);
	}
	async function copyGeneralConstraints(): Promise<void> {
		await apiFetch('POST', `/subordinates/${id}/constraints`);
		load();
	}

	// per-entity-type editors (metadata / metadata-policy)
	let etField = $state('');
	let etPayload = $state('');
	let etKind = $state<'metadata' | 'metadata-policy'>('metadata');
	let etError = $state<string | null>(null);

	async function saveEntityTyped(): Promise<void> {
		etError = null;
		const et = etField.trim();
		if (!et) {
			etError = 'Entity type is required';
			return;
		}
		let body: unknown;
		try {
			body = JSON.parse(etPayload);
		} catch (e) {
			etError = `JSON: ${e instanceof Error ? e.message : String(e)}`;
			return;
		}
		busy = true;
		try {
			await apiFetch('PUT', `/subordinates/${id}/${etKind}/${encodeURIComponent(et)}`, { body });
			load();
		} finally {
			busy = false;
		}
	}

	// ---------- statement tab ----------
	let statement = $state<unknown | null>(null);
	let stmtLoading = $state(false);
	let stmtError = $state<ApiError | null>(null);

	async function loadStatement(): Promise<void> {
		stmtLoading = true;
		stmtError = null;
		try {
			statement = await apiFetch<unknown>('GET', `/subordinates/${id}/statement`);
		} catch (e) {
			stmtError = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			stmtLoading = false;
		}
	}

	// ---------- enroll check tab ----------
	let enrollResult = $state<EnrollCheckResult | null>(null);
	let enrollBusy = $state(false);
	let enrollBusyFlag = $state(false);
	let enrollError = $state<ApiError | null>(null);

	async function runEnroll(): Promise<void> {
		enrollBusy = true;
		enrollBusyFlag = false;
		enrollError = null;
		enrollResult = null;
		try {
			enrollResult = await apiFetch<EnrollCheckResult>('POST', `/subordinates/${id}/enroll-check`);
		} catch (e) {
			if (e instanceof ApiError && e.status === 503) {
				enrollBusyFlag = true;
			} else {
				enrollError = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
			}
		} finally {
			enrollBusy = false;
		}
	}

	const jwksKeys = $derived((details?.jwks as Jwks | undefined)?.keys ?? []);
	const PLACEHOLDER_META_ET = '{"organization_name":"…"}';
	const PLACEHOLDER_POLICY_ET = '{"scope":{"superset_of":["openid"]}}';
</script>

<div class="page">
	<div class="page-header">
		<h1>
			Subordinate <span class="mono">{details?.entity_id ?? id}</span>
		</h1>
		<p class="muted page-desc">Inspect and manage a single subordinate: status, keys, statements, and per-subordinate policies.</p>
		<div class="page-actions">
			{#if details}<StatusBadge status={details.status} />{/if}
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<a class="btn btn-sm" href="/subordinates">← Subordinates</a>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	{#if details}
		<div class="tabs">
			{#each tabs as t (t.id)}
				<button class="tab" class:active={tab === t.id} onclick={() => {
					tab = t.id;
					if (t.id === 'statement' && statement === null) loadStatement();
				}}>
					{t.label}
				</button>
			{/each}
		</div>

		{#if tab === 'details'}
			<div class="card">
				<div class="head">
					<h2>Details</h2>
					<button class="btn btn-sm" onclick={() => (editing = true)}>Edit</button>
				</div>
				<KvTable
					rows={[
						{ label: 'Id', value: details.id },
						{ label: 'Entity ID', value: details.entity_id },
						{ label: 'Status', value: details.status },
						{ label: 'Description', value: details.description },
						{ label: 'Registered entity types', value: details.registered_entity_types ?? [] },
						{ label: 'JWKS refresh', value: details.enable_jwks_update ? 'enabled' : 'disabled' },
						{ label: 'JWKS poll interval', value: details.jwks_poll_interval },
						{ label: 'Crit', value: details.crit?.join(', ') }
					]}
				>
					{#snippet cell(v, label)}
						{#if label === 'Status'}
							<StatusBadge status={v as string} />
						{:else if label === 'Registered entity types'}
							<EntityTypeBadges types={Array.isArray(v) ? (v as string[]) : null} />
						{:else}
							<span class="kv-value">{((v as string | number | null | undefined) ?? '—').toString()}</span>
						{/if}
					{/snippet}
				</KvTable>
				{#if details.additional_claims && Object.keys(details.additional_claims).length}
					<h3 class="subhead">Additional claims</h3>
					<div class="claimtoggle">
						<label class="toggle"><input type="checkbox" bind:checked={claimsJson} /> Show as JSON</label>
					</div>
					{#if claimsJson}
						<JsonBlock value={details.additional_claims} />
					{:else}
						<KvTable
							rows={Object.entries(details.additional_claims as Record<string, unknown>).map(([k, val]) => ({
								label: k,
								value: typeof val === 'string' ? val : JSON.stringify(val)
							}))}
						/>
					{/if}
				{/if}
				<hr />
				<ConfirmAction label="Delete this subordinate" onConfirm={del} icon="🗑" />
			</div>

			{#if editing}
				<div class="modal-backdrop" role="presentation">
					<div class="modal">
						<div class="modal-head">
							<h2>Edit Subordinate</h2>
							<button class="btn btn-ghost btn-sm" onclick={() => (editing = false)}>✕</button>
						</div>
						<RecordForm config={{ fields: DETAIL_FIELDS }} value={details} submitLabel="Update" submitting={busy} onSubmit={patchDetails} onCancel={() => (editing = false)} />
						<p class="muted note">Metadata, metadata policy, constraints and JWKS are edited on their own tabs.</p>
					</div>
				</div>
			{/if}

		{:else if tab === 'status'}
			<div class="card">
				<h2>Status</h2>
				{#if casConflict}
					<div class="banner">
						<span>
							⚠ Status changed under you (409) — another operation modified this subordinate
							{#if conflictDetail}· {conflictDetail}{/if}. Reloaded current state.
						</span>
					</div>
				{/if}
				<ApiErrorBanner error={statusError} onDismiss={() => (statusError = null)} />
				<form
					class="statusform"
					onsubmit={(e) => {
						e.preventDefault();
						changeStatus();
					}}
				>
					<label class="field">
						New status
						<select class="select" bind:value={newStatus}>
							{#each ENTITY_STATUSES as s (s)}
								<option value={s}>{s}</option>
							{/each}
						</select>
					</label>
					<button class="btn btn-accent" type="submit" disabled={busy}>
						{#if busy}<span class="spinner"></span>{/if}
						Change status
					</button>
				</form>
				<p class="muted note">Setting status to <code>active</code> requires the subordinate to have at least one key in its JWKS.</p>
			</div>

		{:else if tab === 'jwks'}
			<div class="card">
				<div class="head">
					<h2>JWKS ({jwksKeys.length})</h2>
					<div class="actions">
						<button class="btn btn-success btn-sm" onclick={() => (addKeyOpen = true)}>+ Add key</button>
					</div>
				</div>
				<ApiErrorBanner error={jwksError} onDismiss={() => (jwksError = null)} />
				<DataTable
					rows={jwksKeys as unknown[]}
					rowKey="kid"
					empty="No keys."
					columns={[
						{ key: 'kid', label: 'Kid' },
						{ key: 'kty', label: 'Kty' },
						{ key: 'crv', label: 'Crv' },
						{ key: 'alg', label: 'Alg' },
						{ key: 'use', label: 'Use' },
						{ key: 'iat', label: 'Issued' },
						{ key: 'nbf', label: 'Not before' },
						{ key: 'exp', label: 'Expires' },
						{ key: '_valid', label: 'Validity' },
						{ key: '_del', label: '' }
					]}
				>
					{#snippet cell(c, r)}
						{#if c.key === '_del'}
							<ConfirmAction label="Delete key" confirmLabel="Delete" size="sm" onConfirm={() => removeKey((r as Jwk).kid)} icon="🗑" />
						{:else if c.key === '_valid'}
							<KeyValidityBadge exp={(r as Jwk & { exp?: number | null }).exp} nbf={(r as Jwk & { nbf?: number | null }).nbf} />
						{:else if c.key === 'iat' || c.key === 'nbf' || c.key === 'exp'}
							<span class="mono">{fmtTs((r as Jwk & { [k: string]: number | null | undefined })[c.key])}</span>
						{:else}
							<span class="mono">{((r as Record<string, unknown>)[c.key] as string | null | undefined) ?? '—'}</span>
						{/if}
					{/snippet}
				</DataTable>
			</div>
			<JsonDocEditor title="Replace all keys (PUT /jwks)" noun="JWKS" load={loadJwks} save={saveJwks} rawOnly />

			{#if addKeyOpen}
				<div class="modal-backdrop" role="presentation">
					<div class="modal">
						<div class="modal-head">
							<h2>Add JWK</h2>
							<button class="btn btn-ghost btn-sm" onclick={() => (addKeyOpen = false)}>✕</button>
						</div>
						<RecordForm
							config={{ fields: [{ name: 'key', label: 'JWK (JSON)', type: 'json', required: true, rows: 8 }] }}
							value={{}}
							submitLabel="Add"
							submitting={busy}
							onSubmit={addKey}
							onCancel={() => (addKeyOpen = false)}
						/>
					</div>
				</div>
			{/if}

		{:else if tab === 'metadata'}
			{#if hasFeature('subordinate_metadata')}
				<JsonDocEditor
					title="Metadata"
					noun="metadata"
					load={loadMetadata}
					save={saveMetadata}
					remove={resetMetadata}
					suggestions={[...METADATA_TYPES]}
					keyHints={metadataKeyHints}
					defaultValueType={metadataDefaultValueType}
					arrayItemType={metadataArrayItemType}
				/>
			{/if}
			{#if hasFeature('subordinate_metadata_entity_type')}
				<div class="card-tight">
					<h2>Metadata for one entity type</h2>
					<div class="etro">
						<label class="field">
							Entity type
							<input class="input mono" placeholder="federation_entity" bind:value={etField} oninput={() => (etKind = 'metadata')} />
						</label>
						<label class="field grow">
							Metadata JSON
							<textarea class="textarea" rows="5" bind:value={etPayload} placeholder={PLACEHOLDER_META_ET}></textarea>
						</label>
						<button class="btn btn-accent" onclick={saveEntityTyped} disabled={busy}>PUT /metadata/{'{entityType}'}</button>
					</div>
					{#if etError}<div class="err">{etError}</div>{/if}
				</div>
			{/if}

		{:else if tab === 'metadata-policy'}
			{#if hasFeature('subordinate_metadata_policy')}
				<div class="card-tight">
					<JsonDocEditor
						title="Metadata policy"
						noun="metadata policy"
						load={loadMetaPolicy}
						save={saveMetaPolicy}
						remove={resetMetaPolicy}
						suggestions={entityTypedPolicySuggestions()}
						keyHints={entityTypedPolicyKeyHints}
						defaultValueType={entityTypedPolicyDefaultValueType}
						arrayItemType={entityTypedPolicyArrayItemType}
					>
						{#snippet actions()}
							<ConfirmAction
								label="Replace with general policy"
								confirmLabel="Confirm replace"
								size="sm"
								onConfirm={copyGeneralMetaPolicy}
							/>
						{/snippet}
					</JsonDocEditor>
				</div>
			{/if}
			{#if hasFeature('subordinate_metadata_policy_entity_type')}
				<div class="card-tight">
					<h2>Metadata policy for one entity type</h2>
					<div class="etro">
						<label class="field">
							Entity type
							<input class="input mono" placeholder="openid_provider" bind:value={etField} oninput={() => (etKind = 'metadata-policy')} />
						</label>
						<label class="field grow">
							Policy JSON
							<textarea class="textarea" rows="5" bind:value={etPayload} placeholder={PLACEHOLDER_POLICY_ET}></textarea>
						</label>
						<button class="btn btn-accent" onclick={saveEntityTyped} disabled={busy}>PUT /metadata-policy/{'{entityType}'}</button>
					</div>
					{#if etError}<div class="err">{etError}</div>{/if}
				</div>
			{/if}

		{:else if tab === 'constraints'}
			{#if hasFeature('subordinate_constraints')}
				<ConstraintsEditor
					title="Constraints"
					load={async () => {
						const c = (await loadConstraints()) as
							| { max_path_length?: number; allowed_entity_types?: string[]; naming_constraints?: { permitted?: string[]; excluded?: string[] } }
							| null
							| undefined;
						return {
							max_path_length: c?.max_path_length,
							allowed_entity_types: c?.allowed_entity_types ?? [],
							permitted: c?.naming_constraints?.permitted ?? [],
							excluded: c?.naming_constraints?.excluded ?? []
						};
					}}
					save={(doc) => saveConstraints('PUT', doc)}
					remove={resetConstraints}
					copyGeneral={copyGeneralConstraints}
				/>
			{/if}

		{:else if tab === 'statement'}
			<div class="card">
				<div class="head">
					<h2>Subordinate statement</h2>
					<button class="btn btn-sm" onclick={loadStatement} disabled={stmtLoading}>
						{#if stmtLoading}<span class="spinner"></span>{/if}
						Fetch
					</button>
				</div>
				<ApiErrorBanner error={stmtError} onDismiss={() => (stmtError = null)} />
				{#if statement}
					<JsonBlock value={statement} />
				{:else}
					<div class="empty">Statement not fetched yet.</div>
				{/if}
			</div>

		{:else if tab === 'enroll-check'}
			<div class="card">
				<div class="head">
					<h2>Enroll check</h2>
					<button class="btn btn-accent" onclick={runEnroll} disabled={enrollBusy}>
						{#if enrollBusy}<span class="spinner"></span>{/if}
						Run enroll entity checker
					</button>
				</div>
				{#if enrollBusyFlag}
					<ApiErrorBanner error={new ApiError(503, { error: 'enroll_check_busy', error_description: 'Too many enroll checks are running; retry later.' })} onDismiss={() => (enrollBusyFlag = false)} />
				{/if}
				<ApiErrorBanner error={enrollError} onDismiss={() => (enrollError = null)} />
				{#if enrollResult}
					<h3 class="subhead">Result</h3>
					<dl class="dl">
						<dt>Configured</dt>
						<dd>{enrollResult.configured ? 'yes' : 'no'}</dd>
						<dt>Ok</dt>
						<dd>
							{#if enrollResult.ok}<span class="badge badge-success"><span class="dot"></span>accepted</span>
							{:else}<span class="badge badge-error"><span class="dot"></span>refused</span>{/if}
						</dd>
						{#if enrollResult.reason_code}
							<dt>Reason code</dt>
							<dd class="kv-value">{enrollResult.reason_code}</dd>
						{/if}
						{#if enrollResult.reason}
							<dt>Reason</dt>
							<dd>{enrollResult.reason}</dd>
						{/if}
						<dt>Entity types checked</dt>
						<dd><EntityTypeBadges types={enrollResult.entity_types} /></dd>
					</dl>
				{:else if !enrollBusy && !enrollBusyFlag}
					<div class="empty">Run the check to see whether the enroll entity checker accepts this subordinate.</div>
				{/if}
			</div>
		{/if}
	{:else if loading}
		<div class="card"><span class="spinner"></span> <span class="muted">Loading subordinate…</span></div>
	{/if}
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		margin-bottom: var(--sp-3);
		flex-wrap: wrap;
	}
	.actions {
		display: flex;
		gap: var(--sp-2);
		align-items: center;
		flex-wrap: wrap;
	}
	.subhead {
		margin: var(--sp-4) 0 var(--sp-2);
	}
	.statusform {
		display: flex;
		gap: var(--sp-4);
		align-items: flex-end;
		flex-wrap: wrap;
	}
	.banner {
		background: #ff5c5c1a;
		border: 1px solid #ff5c5c55;
		color: var(--error);
		border-radius: var(--r-sm);
		padding: 10px 12px;
		font-size: 13px;
		margin-bottom: var(--sp-3);
	}
	.etro {
		display: flex;
		gap: var(--sp-3);
		align-items: flex-start;
		flex-wrap: wrap;
		margin-top: var(--sp-3);
	}
	.grow {
		flex: 1;
		min-width: 260px;
	}
	.err {
		color: var(--error);
		font-size: 12px;
		font-family: var(--mono);
		margin-top: var(--sp-2);
	}
	.note {
		font-size: 12.5px;
		margin-top: var(--sp-3);
	}
	.claimtoggle {
		margin: -6px 0 var(--sp-2);
		font-size: 12px;
	}
	.claimtoggle .toggle {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--muted);
		cursor: pointer;
	}
</style>
