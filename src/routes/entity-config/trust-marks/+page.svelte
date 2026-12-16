<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import RecordForm from '#lib/components/RecordForm.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '#lib/components/RecordForm.svelte';
	import type { TrustMark } from '#lib/api/types.ts';

	const PATH = '/entity-configuration/config/trust-marks';

	let rows = $state<TrustMark[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<TrustMark | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<TrustMark[]>('GET', PATH);
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		if (!payload.trust_mark_type && !payload.trust_mark) {
			throw new Error('Provide a trust mark type, or a trust mark JWT to publish directly.');
		}
		busy = true;
		try {
			await apiFetch<TrustMark>('POST', PATH, { body: payload });
			creating = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function update(payload: Record<string, unknown>): Promise<void> {
		if (!editing) return;
		// PATCH accepts trust_mark_type and renames the trust mark (409 on
		// collision with an existing type); an empty value keeps the current type.
		busy = true;
		try {
			await apiFetch<TrustMark>('PATCH', `${PATH}/${editing.id}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(m: TrustMark | null): Promise<void> {
		if (!m) return;
		await apiFetch<void>('DELETE', `${PATH}/${m.id}`);
		editing = null;
		load();
	}

	const FIELDS: FieldConfig[] = [
		{
			name: 'trust_mark_type',
			label: 'Trust mark type',
			placeholder: 'https://example.org/trust-mark-types/op',
			helper: 'The trust mark type identifier (a URL). Optional when a trust mark JWT is provided (it is then read from the JWT).'
		},
		{
			name: 'trust_mark_issuer',
			label: 'Issuer (external fetching)',
			placeholder: 'https://issuer.example.org',
			helper: 'Issuer this trust mark is fetched from. Leave empty when publishing a JWT directly or self-issuing.'
		},
		{
			name: 'trust_mark',
			label: 'Trust mark JWT (direct)',
			type: 'textarea',
			rows: 4,
			placeholder: 'eyJhbGciOi…',
			helper: 'Publish an already-issued trust mark JWT. Type and issuer are read from the JWT when not provided.'
		},
		{
			name: 'refresh',
			label: 'Auto refresh',
			type: 'boolean',
			default: true,
			helper: 'Automatically refresh the trust mark before it expires instead of leaving it to age.'
		},
		{
			name: 'min_lifetime',
			label: 'Min lifetime (s)',
			type: 'number',
			helper: 'Minimum remaining lifetime (seconds) before the trust mark is refreshed. 0 = server default.'
		},
		{
			name: 'refresh_grace_period',
			label: 'Refresh grace (s)',
			type: 'number',
			helper: 'While a trust mark is still valid, refresh it early once its remaining lifetime drops below this window (seconds) — but still above min_lifetime. 0 = server default.'
		},
		{
			name: 'refresh_rate_limit',
			label: 'Refresh rate limit (s)',
			type: 'number',
			helper: 'Minimum time (seconds) between refresh attempts for this trust mark.'
		},
		{
			name: 'self_issuance_spec',
			label: 'Self-issuance spec',
			type: 'json',
			rows: 5,
			jsonHint: '{"lifetime":86400,"logo_uri":"https://…","additional_claims":{}}',
			helper: 'Spec for a trust mark this entity issues to itself. Lifetime drives automatic refresh.',
			jsonSchema: {
				closed: true,
				fields: [
					{ key: 'lifetime', type: 'number', helper: 'Lifetime of the self-issued trust mark, in seconds.' },
					{ key: 'ref', helper: 'URL reference with details about the trust mark type.' },
					{ key: 'logo_uri', helper: 'URL to the logo associated with this trust mark type.' },
					{ key: 'additional_claims', type: 'object', helper: 'Additional custom claims (key-value pairs) to include in the trust mark.' },
					{ key: 'include_extra_claims_in_info', type: 'boolean', helper: 'Include the additional claims in the published entity configuration info.' }
				]
			}
		}
	];
import { onMount } from 'svelte';

onMount(() => {
	load();
});
</script>

<div class="page">
	<div class="page-header">
		<h1>Entity Config · Trust Marks</h1>
		<p class="muted page-desc">Choose which trust marks are published in this entity's configuration and how each one is sourced.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add trust mark</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="id"
		empty="No trust marks in the entity configuration."
		columns={[
			{ key: 'trust_mark_type', label: 'Type' },
			{ key: 'trust_mark_issuer', label: 'Issuer' },
			{ key: 'source', label: 'Source' },
			{ key: 'refresh', label: 'Refresh' },
			{ key: 'min_lifetime', label: 'Min lifetime', class: 'num' },
			{ key: 'id', label: 'Id', class: 'num' }
		]}
		onRowClick={(r) => (editing = r as TrustMark)}
	>
		{#snippet cell(c, r)}
			{#if c.key === 'source'}
				{#if (r as TrustMark).self_issuance_spec}
					<span class="badge badge-success">self-issued</span>
				{:else if (r as TrustMark).trust_mark}
					<span class="muted">direct JWT</span>
				{:else}
					<span class="muted">external</span>
				{/if}
			{:else if c.key === 'refresh'}
				{(r as TrustMark).refresh ? 'yes' : 'no'}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || editing}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				<div class="modal-head">
					<h2>{creating ? 'Add Trust Mark' : `Edit Trust Mark ${editing?.id ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				<RecordForm
					config={{ fields: FIELDS }}
					value={editing ?? {}}
					submitLabel={creating ? 'Create' : 'Update'}
					submitting={busy}
					onSubmit={creating ? create : update}
					onCancel={() => ((creating = false), (editing = null))}
				/>
				{#if editing}
					<hr />
					<ConfirmAction label="Delete this trust mark" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
