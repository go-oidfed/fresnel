<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import type { AuthorityHint } from '$lib/api/types';

	let rows = $state<AuthorityHint[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<AuthorityHint | null>(null);
	let busy = $state(false);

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

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<AuthorityHint>('POST', '/authorities', { body: payload });
			creating = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function update(payload: Record<string, unknown>): Promise<void> {
		if (!editing) return;
		busy = true;
		try {
			await apiFetch<AuthorityHint>('PATCH', `/authorities/${editing.id}`, { body: payload });
			editing = null;
			load();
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

	const FIELDS: FieldConfig[] = [
		{
			name: 'entity_id',
			label: 'Entity ID',
			required: true,
			placeholder: 'https://authority.example.org',
			helper: 'Entity identifier of the authority (superior) as an https URL.'
		},
		{
			name: 'description',
			label: 'Description',
			helper: 'Optional free-text description of this authority.'
		},
		{
			name: 'jwks_sync',
			label: 'JWKS sync',
			type: 'json',
			rows: 5,
			nullable: true,
			jsonHint: '{"mode":"trigger","timeout":20}',
			helper: 'Notify this authority (superior) when this instance’s federation keys rotate. Empty = no outbound sync notification.',
			jsonSchema: {
				closed: true,
				fields: [
					{
						key: 'mode',
						type: 'string',
						required: true,
						helper: 'none = off; push = POST a signed JWK Set to the superior; trigger = POST this entity_id to the superior (private_key_jwt).'
					},
					{ key: 'jwt_lifetime', type: 'number', helper: 'Lifetime (s) of the signed JWKS JWT in push mode. Default 600. Ignored in other modes.' },
					{ key: 'timeout', type: 'number', helper: 'HTTP client timeout (s) for the sync request. Default 20.' },
					{ key: 'headers', type: 'object', helper: 'Additional HTTP headers set on the sync request.' }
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
		<h1>Authorities</h1>
		<p class="muted page-desc">Manage this entity's authorities (superiors) and how each one's keys are fetched and synced.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add authority hint</button>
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
		onRowClick={(r) => (editing = r as AuthorityHint)}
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
					<ConfirmAction label="Delete this authority hint" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
				{/if}
			</div>
		</div>
	{/if}
</div>
