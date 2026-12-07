<script lang="ts">
	import { onMount } from 'svelte';
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import { canWrite } from '$lib/api/info.svelte';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import RecordForm from '$lib/components/RecordForm.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import type { FieldConfig } from '$lib/components/RecordForm.svelte';
	import { FEATURE_LABELS } from '$lib/features';
	import type { User } from '$lib/api/types';

	let rows = $state<User[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let creating = $state(false);
	let editing = $state<User | null>(null);
	let busy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			rows = await apiFetch<User[]>('GET', '/users');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function create(payload: Record<string, unknown>): Promise<void> {
		busy = true;
		try {
			await apiFetch<User>('POST', '/users', { body: payload });
			creating = false;
			load();
		} finally {
			busy = false;
		}
	}

	async function update(payload: Record<string, unknown>): Promise<void> {
		const uname = editing?.username;
		if (!uname) return;
		busy = true;
		try {
			await apiFetch<User>('PUT', `/users/${encodeURIComponent(uname)}`, { body: payload });
			editing = null;
			load();
		} finally {
			busy = false;
		}
	}

	async function del(u: User | null): Promise<void> {
		const uname = u?.username;
		if (!uname) return;
		await apiFetch<void>('DELETE', `/users/${encodeURIComponent(uname)}`);
		editing = null;
		load();
	}

	// Privilege groups the API gates, selectable per user. Empty selection = full admin (legacy).
	const PRIVILEGE_OPTIONS = Object.keys(FEATURE_LABELS);

	const CREATE_FIELDS: FieldConfig[] = [
		{ name: 'username', label: 'Username', required: true, placeholder: 'alice' },
		{ name: 'password', label: 'Password', required: true, secret: true },
		{ name: 'display_name', label: 'Display name' },
		{
			name: 'privileges',
			label: 'Privileges',
			type: 'privileges',
			options: PRIVILEGE_OPTIONS,
			helper: 'Select the features this user may access and their mode. Empty = full admin (legacy).'
		}
	];

	const EDIT_FIELDS: FieldConfig[] = [
		{ name: 'display_name', label: 'Display name' },
		{
			name: 'password',
			label: 'New password',
			secret: true,
			helper: 'Leave empty to keep the current password.'
		},
		{
			name: 'privileges',
			label: 'Privileges',
			type: 'privileges',
			options: PRIVILEGE_OPTIONS,
			helper: 'Select the features this user may access and their mode. Empty = leave unchanged / full admin.'
		},
		{ name: 'disabled', label: 'Disabled', type: 'boolean' }
	];

	onMount(() => {
		load();
	});
</script>

<div class="page">
	<div class="page-header">
		<h1>Users</h1>
		<p class="muted page-desc">Manage the admin users who can call the admin API and their privileges.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
			{#if canWrite('users')}
				<button class="btn btn-accent btn-sm" onclick={() => (creating = true)}>+ Add user</button>
			{/if}
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<DataTable
		{rows}
		rowKey="username"
		empty="No admin users. With no users stored the admin API is open."
		columns={[
			{ key: 'username', label: 'Username', class: 'num' },
			{ key: 'display_name', label: 'Display name' },
			{ key: 'disabled', label: 'Status' },
			{ key: 'privileges', label: 'Privileges' }
		]}
		onRowClick={(r) => (editing = r as User)}
	>
		{#snippet cell(c, r)}
			{@const u = r as User}
			{#if c.key === 'disabled'}
				{#if u.disabled}
					<span class="badge"><span class="dot"></span>disabled</span>
				{:else}
					<span class="badge badge-success"><span class="dot"></span>active</span>
				{/if}
			{:else if c.key === 'privileges'}
				{#if u.privileges}
					<span class="mono">{u.privileges}</span>
				{:else}
					<span class="muted">full admin</span>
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
					<h2>{creating ? 'Add user' : `Edit user ${editing?.username ?? ''}`}</h2>
					<button class="btn btn-ghost btn-sm" onclick={() => ((creating = false), (editing = null))}>✕</button>
				</div>
				{#if creating}
					<RecordForm
						config={{ fields: CREATE_FIELDS }}
						value={{}}
						submitLabel="Create"
						submitting={busy}
						onSubmit={create}
						onCancel={() => (creating = false)}
					/>
				{:else if editing}
					{#if canWrite('users')}
						<RecordForm
							config={{ fields: EDIT_FIELDS }}
							value={editing}
							submitLabel="Update"
							submitting={busy}
							onSubmit={update}
							onCancel={() => (editing = null)}
						/>
					{:else}
						<p class="muted">Read-only: this principal lacks the <code>users:rw</code> privilege.</p>
					{/if}
					<hr />
					{#if canWrite('users')}
						<ConfirmAction label="Delete this user" onConfirm={() => del(editing)} busy={busy} icon="🗑" />
					{:else}
						<p class="muted">Deleting users requires the <code>users:rw</code> privilege.</p>
					{/if}
				{/if}
			</div>
		</div>
	{/if}
</div>
