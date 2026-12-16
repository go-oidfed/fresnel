<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import { hasFeature } from '#lib/api/info.svelte.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import AdditionalClaimsEditor from '#lib/components/AdditionalClaimsEditor.svelte';
	import EligibilityEditor from '#lib/components/EligibilityEditor.svelte';
	import type { TrustMarkSpec, TrustAnchor, TrustMarkSubject, EligibilityConfig } from '#lib/api/types.ts';
	import { onMount } from 'svelte';

	let rows = $state<TrustMarkSpec[]>([]);
	let tas = $state<TrustAnchor[]>([]);
	let subjectCounts = $state<Record<string, number>>({});
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMarkSpec | null>(null);
	let busy = $state(false);
	let fErr = $state<string | null>(null);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			const [s, a] = await Promise.all([
				apiFetch<TrustMarkSpec[]>('GET', '/trust-marks/issuance-spec'),
				apiFetch<TrustAnchor[]>('GET', '/trust-anchors')
			]);
			rows = s;
			tas = a;
			// DB subject counts per spec (the list endpoint does not carry them).
			const entries = await Promise.all(
				s.map(async (sp) => {
					try {
						const subs = await apiFetch<TrustMarkSubject[]>('GET', `/trust-marks/issuance-spec/${sp.id}/subjects`);
						return [sp.id, subs.length] as const;
					} catch {
						return [sp.id, 0] as const;
					}
				})
			);
			subjectCounts = Object.fromEntries(entries);
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	onMount(load);

	// Eligibility "status" derived from the spec's eligibility config.
	type EligTone = 'off' | 'db' | 'check';
	function eligStatus(sp: TrustMarkSpec): { label: string; tone: EligTone } {
		const mode = sp.eligibility_config?.mode ?? 'db_only';
		switch (mode) {
			case 'check_only':
				return { label: 'checker only', tone: 'check' };
			case 'db_or_check':
				return { label: 'DB or checker', tone: 'check' };
			case 'db_and_check':
				return { label: 'DB and checker', tone: 'check' };
			case 'custom':
				return { label: 'custom checker', tone: 'check' };
			default:
				return { label: 'DB only', tone: 'db' };
		}
	}

	// ------- bespoke add/edit form state -------
	let fType = $state('');
	let fDescription = $state('');
	let fLifetime = $state('');
	let fRef = $state('');
	let fLogo = $state('');
	let fDelegation = $state('');
	let fDelegOn = $state(false);
	let fClaims = $state<Record<string, unknown> | null>(null);
	let fElig = $state<EligibilityConfig | null>(null);
	let fCache = $state('');

	const showEligibility = $derived(hasFeature('eligibility_check'));

	function openCreate(): void {
		creating = true;
		editing = null;
		fType = '';
		fDescription = '';
		fLifetime = '';
		fRef = '';
		fLogo = '';
		fDelegation = '';
		fDelegOn = false;
		fClaims = null;
		fElig = null;
		fCache = '';
		fErr = null;
	}
	function openEdit(s: TrustMarkSpec): void {
		editing = s;
		creating = false;
		fType = s.trust_mark_type;
		fDescription = s.description ?? '';
		fLifetime = s.lifetime === undefined ? '' : String(s.lifetime);
		fRef = s.ref ?? '';
		fLogo = s.logo_uri ?? '';
		fDelegation = s.delegation_jwt ?? '';
		fDelegOn = !!s.delegation_jwt;
		fClaims = s.additional_claims ?? null;
		fElig = s.eligibility_config ?? null;
		fCache = s.cache_ttl === undefined ? '' : String(s.cache_ttl);
		fErr = null;
	}

	function numOrUndef(v: string, label: string): number | undefined {
		const t = v.trim();
		if (!t) return undefined;
		const n = Number(t);
		if (Number.isNaN(n)) throw new Error(`${label} must be a number`);
		return n;
	}

	function buildPayload(): Record<string, unknown> {
		const out: Record<string, unknown> = { trust_mark_type: fType.trim() };
		if (!String(out.trust_mark_type)) throw new Error('Trust mark type is required');
		if (fDescription.trim()) out.description = fDescription.trim();
		const lifetime = numOrUndef(fLifetime, 'Lifetime');
		if (lifetime !== undefined) out.lifetime = lifetime;
		if (fRef.trim()) out.ref = fRef.trim();
		if (fLogo.trim()) out.logo_uri = fLogo.trim();
		if (fDelegOn && fDelegation.trim()) out.delegation_jwt = fDelegation.trim();
		if (fClaims && Object.keys(fClaims).length) out.additional_claims = fClaims;
		if (showEligibility && fElig) out.eligibility_config = fElig;
		const cache = numOrUndef(fCache, 'Cache TTL');
		if (cache !== undefined) out.cache_ttl = cache;
		return out;
	}

	async function submit(): Promise<void> {
		fErr = null;
		let payload: Record<string, unknown>;
		try {
			payload = buildPayload();
		} catch (e) {
			fErr = e instanceof Error ? e.message : String(e);
			return;
		}
		busy = true;
		try {
			if (editing) {
				await apiFetch<TrustMarkSpec>('PATCH', `/trust-marks/issuance-spec/${editing.id}`, { body: payload });
				editing = null;
			} else {
				await apiFetch<TrustMarkSpec>('POST', '/trust-marks/issuance-spec', { body: payload });
				creating = false;
			}
			load();
		} catch (e) {
			fErr = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : e instanceof Error ? e.message : String(e);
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
			<button class="btn btn-accent btn-sm" onclick={openCreate}>+ New spec</button>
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
			{ key: 'description', label: 'Description' },
			{ key: 'logo_uri', label: 'Logo' },
			{ key: 'lifetime', label: 'Lifetime (s)', class: 'num' },
			{ key: 'cache_ttl', label: 'Cache (s)', class: 'num' },
			{ key: 'subjects', label: 'DB subjects', class: 'num' },
			{ key: 'elig', label: 'Eligibility' },
			{ key: 'actions', label: '' }
		]}
		onRowClick={(r) => openEdit(r as TrustMarkSpec)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'logo_uri'}
				{#if (r as TrustMarkSpec).logo_uri}
					<img class="logo" src={(r as TrustMarkSpec).logo_uri ?? ''} alt="logo" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />
				{:else}
					<span class="muted">—</span>
				{/if}
			{:else if c.key === 'subjects'}
				{subjectCounts[(r as TrustMarkSpec).id] ?? '—'}
			{:else if c.key === 'elig'}
				{#if hasFeature('eligibility_check')}
					{@const es = eligStatus(r as TrustMarkSpec)}
					<span class="elig {es.tone}">{es.label}</span>
				{:else}
					<span class="muted">—</span>
				{/if}
			{:else if c.key === 'actions'}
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
			<div class="modal modal-wide">
				<div class="modal-head">
					<h2>{creating ? 'New issuance spec' : `Edit spec ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				<form class="form" onsubmit={(e) => { e.preventDefault(); submit(); }}>
					<div class="grid">
						<label class="field" class:full={true}>
							<span class="lbl" title="The trust mark type identifier this spec describes.">Trust mark type ⓘ</span>
							<input class="input mono" placeholder="https://example.org/trust-marks/foobar" bind:value={fType} />
						</label>
						<label class="field" class:full={true}>
							<span class="lbl" title="Administrator-only description. This is NOT included in the issued trust mark.">Description ⓘ</span>
							<input class="input" placeholder="optional" bind:value={fDescription} />
						</label>
						<label class="field">
							<span class="lbl" title="Lifetime of the issued trust mark, in seconds.">Lifetime ⓘ</span>
							<input class="input" type="number" placeholder="86400" bind:value={fLifetime} />
						</label>
						<label class="field">
							<span class="lbl" title="How long to cache issued trust marks for this type (seconds); 0 disables caching.">Cache TTL ⓘ</span>
							<input class="input" type="number" placeholder="300" bind:value={fCache} />
						</label>
						<label class="field" class:full={true}>
							<span class="lbl" title="Reference URL with details about the trust mark type.">Ref URL ⓘ</span>
							<input class="input" placeholder="https://example.org/specs/trust-marks/foobar" bind:value={fRef} />
						</label>
						<label class="field" class:full={true}>
							<span class="lbl" title="URL to the logo associated with this trust mark type (shown in the list).">Logo URL ⓘ</span>
							<input class="input" placeholder="https://example.org/assets/foobar-logo.png" bind:value={fLogo} />
						</label>

						<div class="field" class:full={true}>
							<label class="cfg-row">
								<input class="checkbox" type="checkbox" bind:checked={fDelegOn} />
								<span class="lbl" title="Delegation JWT issued by the trust mark owner for delegate-issued trust marks.">Delegation JWT ⓘ</span>
							</label>
							{#if fDelegOn}
								<textarea class="textarea mono" rows={3} placeholder="eyJhbGciOi…" bind:value={fDelegation}></textarea>
							{/if}
						</div>

						<div class="field" class:full={true}>
							<span class="lbl" title="General additional claims included in all trust marks of this type (key → value, values are arbitrary JSON).">Additional claims ⓘ</span>
							<AdditionalClaimsEditor value={fClaims} onchange={(v) => (fClaims = v)} />
						</div>

						{#if showEligibility}
							<div class="field" class:full={true}>
								<span class="lbl" title="How trust mark eligibility is determined for this type.">Eligibility ⓘ</span>
								<EligibilityEditor value={fElig} onchange={(v) => (fElig = v)} anchors={tas.map((t) => t.entity_id)} />
							</div>
						{/if}
					</div>

					{#if fErr}<div class="err">{fErr}</div>{/if}
					<div class="actions">
						<button type="button" class="btn" onclick={() => ((creating = false), (editing = null))}>Cancel</button>
						<button class="btn btn-accent" type="submit" disabled={busy}>{#if busy}<span class="spinner"></span>{/if}{editing ? 'Update' : 'Create'}</button>
					</div>
				</form>
				{#if editing}
					<hr />
					<ConfirmAction label="Delete this spec" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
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
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: var(--sp-3);
		align-items: start;
	}
	.field.full {
		grid-column: 1 / -1;
	}
	.elig {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 550;
	}
	.elig::before {
		content: '';
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--muted);
	}
	.elig.db::before {
		background: var(--muted);
	}
	.elig.check::before {
		background: var(--accent);
	}
	.lbl {
		font-size: 12.5px;
		font-weight: 600;
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.cfg-row {
		display: flex;
		align-items: center;
		gap: 8px;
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
	.logo {
		height: 22px;
		width: auto;
		border-radius: 4px;
		vertical-align: middle;
	}
</style>
