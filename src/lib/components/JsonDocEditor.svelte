<script lang="ts">
	// Editor for whole-document resources (metadata, metadata policies,
	// constraints, subordinate config, entity config settings): a JSON
	// textarea plus full-replace PUT / merge PATCH / delete-reset actions.
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from './ApiErrorBanner.svelte';
	import ConfirmAction from './ConfirmAction.svelte';

	let {
		title,
		noun = 'document',
		load,
		save,
		remove,
		reloadKey = ''
	}: {
		title: string;
		noun?: string;
		load: () => Promise<unknown>;
		save: (method: 'PUT' | 'PATCH', doc: unknown) => Promise<unknown>;
		remove?: () => Promise<unknown>;
		/** Changing this key forces a reload (e.g. entityType in the URL). */
		reloadKey?: string;
	} = $props();

	let text = $state('');
	let loading = $state(true);
	let loaded = $state(false);
	let dirty = $state(false);
	let busy = $state(false);
	let error = $state<ApiError | null>(null);
	let message = $state<string | null>(null);
	let parseError = $state<string | null>(null);

	function removeLabel(): string {
		if (noun === 'constraints') return 'Delete constraints';
		if (noun === 'metadata') return 'Delete metadata';
		return `Reset ${noun}`;
	}

	async function reload(): Promise<void> {
		loading = true;
		error = null;
		message = null;
		try {
			const doc = await load();
			text = doc === undefined || doc === null ? '' : JSON.stringify(doc, null, 2);
			loaded = true;
			dirty = false;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: e instanceof Error ? e.message : String(e) });
			loaded = false;
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void reloadKey;
		reload();
	});

	function parse(): unknown | null {
		if (text.trim() === '') return null;
		try {
			const v = JSON.parse(text);
			parseError = null;
			return v;
		} catch (e) {
			parseError = e instanceof Error ? e.message : String(e);
			return undefined;
		}
	}

	async function run(method: 'PUT' | 'PATCH'): Promise<void> {
		const doc = parse();
		if (doc === undefined) return;
		busy = true;
		error = null;
		message = null;
		try {
			const result = await save(method, doc);
			text = result === undefined ? text : JSON.stringify(result, null, 2);
			dirty = false;
			message = method === 'PUT' ? `${noun} replaced (PUT)` : `${noun} merged (PATCH)`;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: e instanceof Error ? e.message : String(e) });
		} finally {
			busy = false;
		}
	}

	async function doRemove(): Promise<void> {
		if (!remove) return;
		busy = true;
		error = null;
		message = null;
		try {
			await remove();
			text = '';
			loaded = false;
			message = `${noun} reset/deleted`;
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: e instanceof Error ? e.message : String(e) });
		} finally {
			busy = false;
		}
	}
</script>

<div class="card-tight">
	<div class="head">
		<h2>{title}</h2>
		{#if message}<span class="ok">{message}</span>{/if}
	</div>
	<ApiErrorBanner {error} onDismiss={() => (error = null)} />
	{#if loading}
		<div class="row"><span class="spinner"></span><span class="muted">Loading…</span></div>
	{:else if loaded}
		<textarea class="textarea" rows="12" bind:value={text} oninput={() => (dirty = true)}></textarea>
		{#if parseError}<div class="perr">JSON: {parseError}</div>{/if}
		<div class="actions">
			<button class="btn btn-accent btn-sm" onclick={() => run('PUT')} disabled={busy || !!parseError} title="Full replacement; omitted fields reset">
				PUT · replace
			</button>
			<button class="btn btn-sm" onclick={() => run('PATCH')} disabled={busy || !!parseError} title="JSON Merge Patch (RFC 7386)">
				PATCH · merge
			</button>
			{#if remove}
				<ConfirmAction
					label={removeLabel()}
					confirmLabel={removeLabel()}
					onConfirm={doRemove}
					busy={busy}
					icon="🗑"
				/>
			{/if}
			{#if dirty}
				<button class="btn btn-ghost btn-sm" onclick={reload} disabled={busy} title="Discard local edits">revert</button>
			{/if}
		</div>
		<div class="muted note">PUT replaces the whole resource (omitted fields reset); PATCH merges (RFC 7386).</div>
	{/if}
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2);
		margin-bottom: var(--sp-3);
	}
	.ok {
		color: var(--success);
		font-size: 12.5px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.actions {
		display: flex;
		gap: var(--sp-2);
		margin-top: var(--sp-3);
		flex-wrap: wrap;
	}
	.perr {
		color: var(--error);
		font-size: 12px;
		font-family: var(--mono);
		margin-top: var(--sp-1);
	}
	.note {
		font-size: 12px;
		margin-top: var(--sp-2);
	}
</style>
