<script lang="ts">
	import { onMount } from 'svelte';
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import { canWrite } from '#lib/api/info.svelte.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import RecordForm from '#lib/components/RecordForm.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import CopyButton from '#lib/components/CopyButton.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import { fmtDateTime } from '#lib/format.ts';
	import type { FieldConfig } from '#lib/components/RecordForm.svelte';
	import { PRIVILEGE_OPTIONS } from '#lib/privileges.ts';
	import type { AdminToken, CreateTokenResult, TokenListPage } from '#lib/api/types.ts';

	let rows = $state<AdminToken[]>([]);
	let total = $state(0);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let kind = $state<'service' | 'session'>('service');
	let nameFilter = $state('');
	let actorFilter = $state('');
	let statusFilter = $state('');
	let privilegeFilter = $state('');
	let limit = $state(25);
	let offset = $state(0);
	let creating = $state(false);
	let viewing = $state<AdminToken | null>(null);
	let result = $state<CreateTokenResult | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			const q: Record<string, string> = {};
			if (kind === 'session') q.kind = 'session';
			if (nameFilter.trim()) q.name = nameFilter.trim();
			if (actorFilter.trim()) q.actor = actorFilter.trim();
			if (statusFilter) q.status = statusFilter;
			if (privilegeFilter) q.privilege = privilegeFilter;
			q.limit = String(limit);
			q.offset = String(offset);
			const page = await apiFetch<TokenListPage>('GET', '/tokens', { query: q });
			rows = page.items;
			total = page.pagination.total;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}
	function apply(): void {
		offset = 0;
		load();
	}
	function goPage(o: number): void {
		offset = o;
		load();
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			result = await apiFetch<CreateTokenResult>('POST', '/tokens', { body: payload });
			creating = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function revoke(): Promise<void> {
		const t = viewing;
		if (!t) return;
		busy = true;
		try {
			await apiFetch<void>('DELETE', `/tokens/${t.id}`);
			viewing = null;
			load();
		} finally {
			busy = false;
		}
	}

	const FIELDS: FieldConfig[] = [
		{ name: 'name', label: 'Name', required: true, placeholder: 'ci-deploy' },
		{ name: 'actor', label: 'Actor', placeholder: 'attribution name; defaults to the creator' },
		{ name: 'allow_actor_override', label: 'Allow X-Actor override', type: 'boolean' },
		{
			name: 'privileges',
			label: 'Privileges',
			type: 'privileges',
			options: PRIVILEGE_OPTIONS,
			helper: 'Select the features this token may access and their mode. Empty = full admin (legacy).'
		},
		{ name: 'expires_at', label: 'Expires at (local time)', type: 'datetime', helper: 'Leave empty for an unlimited token.' }
	];

	onMount(() => {
		load();
	});
</script>

<div class="page">
	<div class="page-header">
		<h1>Tokens</h1>
		<p class="muted page-desc">Create and revoke service tokens used to call the admin API.</p>
		<div class="page-actions">
			{#if canWrite('tokens')}
				<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Create service token</button>
			{/if}
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="seg">
		<button class="seg-btn" class:active={kind === 'service'} onclick={() => ((kind = 'service'), load())}>Service</button>
		<button class="seg-btn" class:active={kind === 'session'} onclick={() => ((kind = 'session'), load())}>Session</button>
	</div>

	<div class="card-tight filters">
		<label class="field">
			Name
			<input class="input mono" bind:value={nameFilter} onchange={apply} />
		</label>
		<label class="field">
			Actor
			<input class="input mono" bind:value={actorFilter} onchange={apply} />
		</label>
		<label class="field">
			Status
			<select class="select" bind:value={statusFilter} onchange={apply}>
				<option value="">all</option>
				<option value="active">active</option>
				<option value="expired">expired</option>
				<option value="revoked">revoked</option>
			</select>
		</label>
		<label class="field">
			Privilege
			<select class="select" bind:value={privilegeFilter} onchange={apply}>
				<option value="">all</option>
				{#each PRIVILEGE_OPTIONS as g (g)}
					<option value={g}>{g}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			Rows
			<input class="input" type="number" min="1" bind:value={limit} onchange={apply} />
		</label>
	</div>

	{#if total > limit || offset > 0}
		<Pagination total={total} {limit} {offset} onPage={goPage} />
	{/if}

	<DataTable
		{rows}
		rowKey="id"
		empty={kind === 'service' ? 'No service tokens.' : 'No session tokens.'}
		columns={[
			{ key: 'id', label: 'Id', class: 'num' },
			{ key: 'name', label: 'Name' },
			{ key: 'actor', label: 'Actor' },
			{ key: 'privileges', label: 'Privileges' },
			{ key: 'expires_at', label: 'Expires' },
			{ key: 'status', label: 'Status' }
		]}
		onRowClick={(r) => (viewing = r as AdminToken)}
	>
		{#snippet cell(c, r)}
			{@const t = r as AdminToken}
			{#if c.key === 'status'}
				{#if t.revoked_at}
					<span class="badge badge-error"><span class="dot"></span>revoked</span>
				{:else if t.expires_at && new Date(t.expires_at) < new Date()}
					<span class="badge"><span class="dot"></span>expired</span>
				{:else}
					<span class="badge badge-success"><span class="dot"></span>active</span>
				{/if}
			{:else if c.key === 'expires_at'}
				{#if t.expires_at}
					<span class="mono">{fmtDateTime(t.expires_at)}</span>
				{:else}
					<span class="muted">unlimited</span>
				{/if}
			{:else if c.key === 'privileges'}
				{#if t.privileges}
					<span class="mono">{t.privileges}</span>
				{:else}
					<span class="muted">full admin</span>
				{/if}
			{:else}
				<span>{((r as Record<string, unknown>)[c.key] as string | number | null | undefined) ?? '—'}</span>
			{/if}
		{/snippet}
	</DataTable>

	{#if creating || viewing || result}
		<div class="modal-backdrop" role="presentation">
			<div class="modal">
				{#if result}
					<div class="modal-head">
						<h2>Service Token Created</h2>
						<button class="btn btn-ghost btn-sm" onclick={() => (result = null)}>✕</button>
					</div>
					<p class="muted">The raw token value is shown only once — copy it now.</p>
					<div class="token-row">
						<div class="token-box mono">{result.access_token}</div>
						<CopyButton value={result.access_token} label="Copy" />
					</div>
					<div class="kvrow">
						<span class="muted">Name</span>
						<span>{result.name}</span>
						<span class="muted">Actor</span>
						<span>{result.actor}</span>
						<span class="muted">Expires</span>
						<span>{result.expires_at ?? 'unlimited'}</span>
					</div>
					<div class="actions">
						<button class="btn btn-accent" onclick={() => (result = null)}>Done</button>
					</div>
				{:else if creating}
					<div class="modal-head">
						<h2>Create Service Token</h2>
						<button class="btn btn-ghost btn-sm" onclick={() => (creating = false)}>✕</button>
					</div>
					<RecordForm
						config={{ fields: FIELDS }}
						value={{}}
						submitLabel="Create"
						submitting={busy}
						onSubmit={create}
						onCancel={() => (creating = false)}
					/>
				{:else if viewing}
					<div class="modal-head">
						<h2>Token #{viewing.id} · {viewing.name}</h2>
						<button class="btn btn-ghost btn-sm" onclick={() => (viewing = null)}>✕</button>
					</div>
					<dl class="dl">
						<dt>Kind</dt>
						<dd class="kv-value">{viewing.kind}</dd>
						<dt>Actor</dt>
						<dd class="kv-value">{viewing.actor}</dd>
						{#if viewing.owner_username}
							<dt>Owner</dt>
							<dd class="kv-value">{viewing.owner_username}</dd>
						{/if}
						<dt>Privileges</dt>
						<dd class="kv-value">{viewing.privileges || 'full admin (legacy)'}</dd>
						<dt>X-Actor override</dt>
						<dd class="kv-value">{viewing.allow_actor_override ? 'allowed' : 'no'}</dd>
						<dt>Created</dt>
						<dd class="kv-value mono">{viewing.created_at}</dd>
						<dt>Expires</dt>
						<dd class="kv-value mono">{viewing.expires_at ?? 'unlimited'}</dd>
						<dt>Revoked</dt>
						<dd class="kv-value mono">{viewing.revoked_at ?? '—'}</dd>
					</dl>
					{#if !viewing.revoked_at}
						<hr />
						{#if canWrite('tokens')}
							<ConfirmAction label="Revoke this token" onConfirm={revoke} busy={busy} icon="🗑" />
						{:else}
							<p class="muted">Revoking tokens requires the <code>tokens:rw</code> privilege.</p>
						{/if}
					{/if}
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: var(--sp-3);
		align-items: end;
		margin-bottom: var(--sp-3);
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--r);
		overflow: hidden;
		margin-bottom: var(--sp-3);
	}
	.seg-btn {
		background: none;
		border: none;
		padding: 5px 14px;
		font-size: 12.5px;
		color: var(--muted);
		cursor: pointer;
		font-family: var(--font);
	}
	.seg-btn.active {
		background: var(--accent-dim);
		color: color-mix(in srgb, var(--accent) 45%, white);
	}
	.token-box {
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--r);
		padding: var(--sp-3);
		font-size: 12.5px;
		word-break: break-all;
		user-select: all;
		flex: 1;
	}
	.token-row {
		display: flex;
		gap: var(--sp-2);
		align-items: center;
		margin: var(--sp-3) 0;
	}
	.kvrow {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px 16px;
		font-size: 13px;
		margin: var(--sp-3) 0;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
	}
</style>
