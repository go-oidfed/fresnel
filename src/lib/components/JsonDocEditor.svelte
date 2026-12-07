<script lang="ts">
	// Editor for whole-document resources (metadata, metadata policies,
	// constraints, subordinate config, entity config settings): a JSON
	// textarea plus full-replace PUT / merge PATCH / delete-reset actions.
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from './ApiErrorBanner.svelte';
	import ConfirmAction from './ConfirmAction.svelte';
	import { tick } from 'svelte';

	let {
		title,
		noun = 'document',
		load,
		save,
		remove,
		reloadKey = '',
		suggestions = [],
		onSaved = () => {}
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
	} = $props();

	let text = $state('');
	let loading = $state(true);
	let loaded = $state(false);
	let dirty = $state(false);
	let busy = $state(false);
	let error = $state<ApiError | null>(null);
	let message = $state<string | null>(null);
	let parseError = $state<string | null>(null);

	// JSON key autocomplete (empty suggestions disabling it).
	let taEl = $state<HTMLTextAreaElement | null>(null);
	let matches = $state<string[]>([]);
	let selIdx = $state(0);

	/** The unclosed `"partial` (if any) before the caret, or null. */
	function currentPartial(): { qStart: number; q: string } | null {
		const el = taEl;
		if (!el) return null;
		const pos = el.selectionStart;
		const before = el.value.slice(0, pos);
		const m = /"([^"]*)$/.exec(before);
		if (!m) return null;
		return { qStart: pos - m[1].length, q: m[1] };
	}

	function onEdit(): void {
		dirty = true;
		if (!suggestions.length) {
			matches = [];
			return;
		}
		const p = currentPartial();
		if (!p || p.q.length === 0) {
			matches = [];
			return;
		}
		const q = p.q.toLowerCase();
		matches = suggestions.filter((s) => s.toLowerCase().startsWith(q));
		selIdx = 0;
	}

	async function applyMatch(key: string): Promise<void> {
		const el = taEl;
		if (!el) return;
		const pos = el.selectionStart;
		const before = el.value.slice(0, pos);
		const after = el.value.slice(pos);
		// qStart is the start of the partial key (right after the opening quote).
		// Keep everything up to and including the quote (slice(0, qStart)), drop the
		// partial, then append the full key and a closing quote.
		const qStart = pos - (/"([^"]*)$/.exec(before)?.[1].length ?? 0);
		text = `${before.slice(0, qStart)}${key}"${after}`;
		matches = [];
		dirty = true;
		await tick();
		el.focus();
		const caret = qStart + key.length + 1; // after the closing quote
		el.selectionStart = el.selectionEnd = caret;
	}

	function onKeyDown(e: KeyboardEvent): void {
		if (!matches.length) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			selIdx = (selIdx + 1) % matches.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			selIdx = (selIdx - 1 + matches.length) % matches.length;
		} else if (e.key === 'Enter' || e.key === 'Tab') {
			e.preventDefault();
			applyMatch(matches[selIdx]);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			matches = [];
		}
	}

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
		<div class="rel">
			<textarea
				class="textarea"
				rows="12"
				bind:this={taEl}
				bind:value={text}
				oninput={onEdit}
				onkeydown={onKeyDown}
				onblur={() => {
					matches = [];
					parse();
				}}
			></textarea>
			{#if matches.length > 0}
				<ul class="suggests" role="listbox">
					{#each matches as m, i (m)}
						<li role="presentation">
							<button
								type="button"
								class="opt"
								class:active={i === selIdx}
								role="option"
								aria-selected={i === selIdx}
								tabindex="-1"
								onmousedown={(e) => e.preventDefault()}
								onclick={() => applyMatch(m)}
							>{m}</button>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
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
	.rel {
		position: relative;
	}
	.suggests {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 20;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		box-shadow: 0 8px 24px #00000066;
		list-style: none;
		margin: 0;
		padding: var(--sp-1);
		max-height: 180px;
		overflow-y: auto;
	}
	.suggests li {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.suggests .opt {
		width: 100%;
		text-align: left;
		background: none;
		border: none;
		padding: 4px 8px;
		cursor: pointer;
		font-family: var(--mono);
		font-size: 12px;
		color: var(--fg);
		border-radius: 4px;
	}
	.suggests .opt.active {
		background: var(--accent-dim);
		color: var(--fg);
	}
	.note {
		font-size: 12px;
		margin-top: var(--sp-2);
	}
</style>
