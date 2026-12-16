<script lang="ts">
	// Editor for whole-document resources (metadata, metadata policies,
	// constraints, subordinate config, entity config settings): a JSON
	// textarea plus full-replace PUT / merge PATCH / delete-reset actions.
	import { ApiError } from '#lib/api/errors.ts';
	import { prefs } from '#lib/preferences.svelte.ts';
	import ApiErrorBanner from './ApiErrorBanner.svelte';
	import ConfirmAction from './ConfirmAction.svelte';
	import JsonFormEditor from './JsonFormEditor.svelte';
	import JsonRawEditor from './JsonRawEditor.svelte';

	let {
		title,
		noun = 'document',
		load,
		save,
		remove,
		reloadKey = '',
		suggestions = [],
		onSaved = () => {},
		keyHints,
		defaultValueType,
		arrayItemType,
		rawOnly = false,
		actions
	}: {
		title: string;
		noun?: string;
		load: () => Promise<unknown>;
		save: (method: 'PUT' | 'PATCH', doc: unknown) => Promise<unknown>;
		remove?: () => Promise<unknown>;
		/** Changing this key forces a reload (e.g. entityType in the URL). */
		reloadKey?: string;
		/** JSON keys offered as autocomplete while typing after a `"`. */
		suggestions?: string[];
		/** Called after a successful save (PUT/PATCH) or reset. */
		onSaved?: () => void;
		/** Context-aware key suggestions for the guided form's add-key flow. */
		keyHints?: (path: string) => string[];
		/** Default type for a newly added key in the guided form. */
		defaultValueType?: (path: string, key: string) => import('../json-type').JsonType;
		/** Element type to use when adding an item to an array in the guided form. */
		arrayItemType?: (path: string) => import('../json-type').JsonType;
		/** Only offer the raw JSON textarea (no guided form), e.g. for a bare JWKS. */
		rawOnly?: boolean;
		/** Optional extra action buttons rendered next to PUT/PATCH/reset. */
		actions?: import('svelte').Snippet;
	} = $props();

	let text = $state('');
	let loading = $state(true);
	let loaded = $state(false);
	let dirty = $state(false);
	let busy = $state(false);
	let error = $state<ApiError | null>(null);
	let message = $state<string | null>(null);
	let parseError = $state<string | null>(null);

	// JSON key autocomplete lives in JsonRawEditor.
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

	// Guided form vs raw JSON view. Default follows the user preference (form
	// unless they chose raw); rawOnly forces raw regardless.
	let viewMode = $state<'form' | 'raw'>(initViewMode());
	function initViewMode(): 'form' | 'raw' {
		return rawOnly ? 'raw' : prefs().editorMode;
	}
	const parsedDoc = $derived.by(() => {
		if (text.trim() === '') return null;
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	});
	function onFormChange(v: unknown): void {
		text = v === null || v === undefined ? '' : JSON.stringify(v, null, 2);
		parseError = null;
		dirty = true;
	}

	/**
	 * Empty the editor for a fresh start (local only; `revert` restores the
	 * stored document). Useful for building a PATCH payload: with JSON Merge
	 * Patch, keys absent from the sent object keep their current values, so a
	 * cleared form lets the user provide only the keys that should change.
	 */
	function clearForm(): void {
		text = '{}';
		parseError = null;
		dirty = true;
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
			onSaved();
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
			onSaved();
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
		<div class="viewbar">
			{#if !rawOnly}
				<span class="mode-label">{viewMode === 'form' ? 'Guided form' : 'Raw JSON'}</span>
				<div class="seg" role="group" aria-label="Editor mode">
					<button type="button" class="seg-btn" class:active={viewMode === 'form'} onclick={() => (viewMode = 'form')}>Form</button>
					<button type="button" class="seg-btn" class:active={viewMode === 'raw'} onclick={() => (viewMode = 'raw')}>Raw JSON</button>
				</div>
			{/if}
		</div>
		{#if viewMode === 'form'}
			<div class="formwrap">
				<JsonFormEditor value={parsedDoc} onchange={onFormChange} {keyHints} {defaultValueType} {arrayItemType} />
			</div>
		{:else}
			<div class="formwrap">
				<JsonRawEditor
					value={text}
					onchange={(t) => {
						text = t;
						dirty = true;
					}}
					onblur={parse}
					{keyHints}
					{suggestions}
					rows={12}
				/>
			</div>
			{#if parseError}<div class="perr">JSON: {parseError}</div>{/if}
		{/if}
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
			{#if actions}{@render actions()}{/if}
			<button
				class="btn btn-ghost btn-sm"
				onclick={clearForm}
				disabled={busy}
				title="Clear all data from the form. With PATCH, only the keys you add are sent — unlisted keys keep their current values. Set a value to null to delete it."
			>
				Clear form
			</button>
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
	.viewbar {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: var(--sp-2);
		margin-bottom: var(--sp-2);
	}
	.mode-label {
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		overflow: hidden;
	}
	.seg-btn {
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
		font-size: 12px;
		padding: 3px 10px;
	}
	.seg-btn.active {
		background: var(--accent-dim);
		color: var(--fg);
	}
	.formwrap {
		height: max(240px, calc(100dvh - 300px));
		overflow: hidden;
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-2);
		background: var(--surface);
	}
	.formwrap :global(.jfed) {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
	}
	.formwrap :global(.rel) {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.note {
		font-size: 12px;
		margin-top: var(--sp-2);
	}
</style>
