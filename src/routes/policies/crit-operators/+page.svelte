<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import DataTable from '#lib/components/DataTable.svelte';
	import ConfirmAction from '#lib/components/ConfirmAction.svelte';
	import { onMount } from 'svelte';
	import type { MetadataPolicyOperatorName } from '#lib/api/types.ts';

	let ops = $state<string[]>([]);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);

	// --- POST: add one operator ---
	let adding = $state('');
	let addError = $state<string | null>(null);
	let addBusy = $state(false);

	// --- PUT: replace the whole list ---
	let listText = $state('[]');
	let listError = $state<string | null>(null);
	let listBusy = $state(false);

	async function load(): Promise<void> {
		loading = true;
		error = null;
		try {
			ops = await apiFetch<MetadataPolicyOperatorName[]>('GET', '/subordinates/metadata-policy-crit');
			listText = ops.length ? JSON.stringify(ops, null, 2) : '';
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
		addBusy = true;
		try {
			// POST expects a single operator name as a JSON string body.
			await apiFetch<void>('POST', '/subordinates/metadata-policy-crit', { body: JSON.stringify(name) });
			adding = '';
			await load();
		} catch (e) {
			addError = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}` : String(e);
		} finally {
			addBusy = false;
		}
	}

	async function replaceList(): Promise<void> {
		listError = null;
		let names: string[];
		try {
			names = JSON.parse(listText || '[]');
		} catch (e) {
			listError = `Invalid JSON: ${e instanceof Error ? e.message : String(e)}`;
			return;
		}
		if (!Array.isArray(names) || names.some((n) => typeof n !== 'string')) {
			listError = 'Expected a JSON array of operator names, e.g. ["except","essential"]';
			return;
		}
		listBusy = true;
		try {
			await apiFetch<void>('PUT', '/subordinates/metadata-policy-crit', { body: names.map((n) => n.trim()).filter(Boolean) });
			await load();
		} catch (e) {
			listError = e instanceof ApiError ? `${e.code} — ${e.description ?? ''}` : String(e);
		} finally {
			listBusy = false;
		}
	}

	async function remove(op: string): Promise<void> {
		await apiFetch<void>('DELETE', `/subordinates/metadata-policy-crit/${encodeURIComponent(op)}`);
		await load();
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
		<h2>Add one operator · POST</h2>
		<form class="addrow" onsubmit={(e) => { e.preventDefault(); add(); }}>
			<input class="input mono" placeholder="operator name, e.g. subset_of" bind:value={adding} disabled={addBusy} />
			<button class="btn btn-accent btn-sm" type="submit" disabled={addBusy}>
				{#if addBusy}<span class="spinner"></span>{/if}
				POST · add
			</button>
		</form>
		{#if addError}<div class="err">{addError}</div>{/if}
		<p class="muted note">POST adds a single operator; the <code>DELETE</code> action per row removes one.</p>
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

	<div class="card-tight">
		<h2>Replace entire list · PUT</h2>
		<p class="muted note">PUT replaces the whole list with the JSON array below.</p>
		<textarea class="input mono lstext" rows="6" bind:value={listText} placeholder='["except", "essential"]'></textarea>
		<div class="actions">
			<ConfirmAction
				label="PUT · replace"
				confirmLabel="Confirm replace"
				className="btn-accent"
				icon=""
				busy={listBusy}
				onConfirm={replaceList}
			/>
		</div>
		{#if listError}<div class="err">{listError}</div>{/if}
	</div>

	<p class="muted note">
		Operators listed here are advertised as critical in subordinate statements: recipients MUST understand them.
	</p>
</div>

<style>
	h2 {
		font-size: 14px;
		margin-bottom: var(--sp-2);
	}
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
	.lstext {
		width: 100%;
		font-family: var(--mono);
		font-size: 12px;
		white-space: pre;
		resize: vertical;
	}
	.actions {
		margin-top: var(--sp-3);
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
