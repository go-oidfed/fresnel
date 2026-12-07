<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import { onMount } from 'svelte';
	import type { MetadataPolicyOperatorName } from '$lib/api/types';

	let ops = $state<string[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);
	let adding = $state('');
	let addError = $state<string | null>(null);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			ops = await apiFetch<MetadataPolicyOperatorName[]>('GET', '/subordinates/metadata-policy-crit');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function add(): Promise<void> {
		addError = null;
		const name = adding.trim();
		if (!name) return;
		try {
			await apiFetch<void>('POST', '/subordinates/metadata-policy-crit', { body: name });
			adding = '';
			load();
		} catch (e) {
			addError = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}` : String(e);
		}
	}

	async function setAll(): Promise<void> {
		await apiFetch<void>('PUT', '/subordinates/metadata-policy-crit', { body: ops });
		load();
	}

	async function remove(op: string): Promise<void> {
		await apiFetch<void>('DELETE', `/subordinates/metadata-policy-crit/${encodeURIComponent(op)}`);
		load();
	}

	onMount(load);
</script>

<div class="page">
	<div class="page-header">
		<h1>Critical Metadata Policy Operators</h1>
		<p class="muted page-desc">Advertise the metadata policy operators recipients MUST understand in subordinate statements.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={load} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<div class="card-tight">
		<form class="addrow" onsubmit={(e) => { e.preventDefault(); add(); }}>
			<input class="input mono" placeholder="operator name, e.g. subset_of" bind:value={adding} />
			<button class="btn btn-accent btn-sm" type="submit">POST · add</button>
			<button class="btn btn-ghost btn-sm" type="button" onclick={setAll} title="PUT replaces the whole list with the current table contents">PUT · save list</button>
		</form>
		{#if addError}<div class="err">{addError}</div>{/if}
	</div>

	<DataTable
		rows={ops as unknown[]}
		rowKey="__op"
		empty="No critical operators."
		columns={[{ key: 'op', label: 'Operator' }, { key: '_del', label: '' }]}
	>
		{#snippet cell(c, r)}
			{#if c.key === '_del'}
				<ConfirmAction label="Delete" confirmLabel="Delete" size="sm" onConfirm={() => remove(r as string)} icon="" />
			{:else}
				<span class="mono">{r as string}</span>
			{/if}
		{/snippet}
	</DataTable>

	<p class="muted note">
		Operators listed here are advertised as critical in subordinate statements: recipients MUST understand them.
		<code>PUT</code> replaces the whole list; <code>POST</code> adds one; the per-row action deletes one.
	</p>
</div>

<style>
	.addrow {
		display: flex;
		gap: var(--sp-2);
		align-items: center;
		flex-wrap: wrap;
	}
	.addrow .input {
		flex: 1;
		min-width: 240px;
	}
	.err {
		color: var(--error);
		font-size: 12px;
		font-family: var(--mono);
		margin-top: var(--sp-2);
	}
	.note {
		font-size: 12.5px;
	}
</style>
