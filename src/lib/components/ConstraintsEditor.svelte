<script lang="ts">
	// Dedicated form editor for the Constraints resource (well-defined type),
	// replacing the generic JSON editor: max_path_length, allowed entity
	// types and naming constraints (permitted/excluded subtrees).
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from './ApiErrorBanner.svelte';
	import ConfirmAction from './ConfirmAction.svelte';

	export interface ConstraintsDoc {
		max_path_length?: number;
		allowed_entity_types?: string[];
		permitted?: string[];
		excluded?: string[];
	}

	let { title, load, save, remove, copyGeneral, copyLabel }: {
		title: string;
		load: () => Promise<ConstraintsDoc>;
		save: (doc: Record<string, unknown>) => Promise<unknown>;
		remove?: () => Promise<unknown>;
		copyGeneral?: () => Promise<unknown>;
		copyLabel?: string;
	} = $props();

	let doc = $state<ConstraintsDoc>({});
	let loading = $state(true);
	let error = $state<ApiError | null>(null);
	let busy = $state(false);
	let message = $state<string | null>(null);

	async function reload(): Promise<void> {
		loading = true;
		error = null;
		try {
			const d = await load();
			doc = {
				max_path_length: d.max_path_length,
				allowed_entity_types: [...(d.allowed_entity_types ?? [])],
				permitted: [...((d as ConstraintsDoc).permitted ?? [])],
				excluded: [...((d as ConstraintsDoc).excluded ?? [])]
			};
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: e instanceof Error ? e.message : String(e) });
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void reload();
	});

	let maxPath = $derived(doc.max_path_length === undefined ? '' : String(doc.max_path_length));

	function build(): Record<string, unknown> {
		const out: Record<string, unknown> = {};
		if (doc.max_path_length !== undefined) out.max_path_length = doc.max_path_length;
		const allowed = (doc.allowed_entity_types ?? []).map((s) => s.trim()).filter(Boolean);
		if (allowed.length) out.allowed_entity_types = allowed;
		const permitted = (doc.permitted ?? []).map((s) => s.trim()).filter(Boolean);
		const excluded = (doc.excluded ?? []).map((s) => s.trim()).filter(Boolean);
		if (permitted.length || excluded.length) out.naming_constraints = { permitted, excluded };
		return out;
	}

	async function runPart(): Promise<void> {
		busy = true;
		error = null;
		message = null;
		try {
			await save(build());
			message = 'constraints saved';
			reload();
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: e instanceof Error ? e.message : String(e) });
		} finally {
			busy = false;
		}
	}

	async function reset(): Promise<void> {
		if (!remove) return;
		await remove();
		reload();
	}

	function setItem(key: 'allowed_entity_types' | 'permitted' | 'excluded', i: number, v: string): void {
		const arr = [...(doc[key] ?? [])];
		arr[i] = v;
		doc = { ...doc, [key]: arr };
	}
	function addItem(key: 'allowed_entity_types' | 'permitted' | 'excluded'): void {
		doc = { ...doc, [key]: [...(doc[key] ?? []), ''] };
	}
	function removeItem(key: 'allowed_entity_types' | 'permitted' | 'excluded', i: number): void {
		doc = { ...doc, [key]: (doc[key] ?? []).filter((_, j) => j !== i) };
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
	{:else}
		<div class="fields">
			<label class="field">
				<span class="lbl">Max path length <span class="opt">(optional)</span></span>
				<input
					class="input"
					type="number"
					min="0"
					value={maxPath}
					onchange={(e) => {
						const raw = (e.currentTarget as HTMLInputElement).value;
						doc = { ...doc, max_path_length: raw.trim() === '' ? undefined : Number(raw) };
					}}
				/>
			</label>

			<div class="field">
				<span class="lbl">Allowed entity types <span class="opt">(optional)</span></span>
				{#each doc.allowed_entity_types ?? [] as et, i (i)}
					<div class="row-cell">
						<input class="input mono" placeholder="openid_provider" value={et} onchange={(e) => setItem('allowed_entity_types', i, (e.currentTarget as HTMLInputElement).value)} />
						<button class="btn btn-ghost btn-sm" type="button" title="Remove" onclick={() => removeItem('allowed_entity_types', i)}>×</button>
					</div>
				{/each}
				<button class="btn btn-ghost btn-sm" type="button" onclick={() => addItem('allowed_entity_types')}>+ add entity type</button>
			</div>

			<div class="field">
				<span class="lbl">Naming constraints — permitted subtrees <span class="opt">(optional)</span></span>
				{#each doc.permitted ?? [] as s, i (i)}
					<div class="row-cell">
						<input class="input mono" placeholder=".example.com" value={s} onchange={(e) => setItem('permitted', i, (e.currentTarget as HTMLInputElement).value)} />
						<button class="btn btn-ghost btn-sm" type="button" title="Remove" onclick={() => removeItem('permitted', i)}>×</button>
					</div>
				{/each}
				<button class="btn btn-ghost btn-sm" type="button" onclick={() => addItem('permitted')}>+ add subtree</button>
			</div>

			<div class="field">
				<span class="lbl">Naming constraints — excluded subtrees <span class="opt">(optional)</span></span>
				{#each doc.excluded ?? [] as s, i (i)}
					<div class="row-cell">
						<input class="input mono" placeholder="east.example.com" value={s} onchange={(e) => setItem('excluded', i, (e.currentTarget as HTMLInputElement).value)} />
						<button class="btn btn-ghost btn-sm" type="button" title="Remove" onclick={() => removeItem('excluded', i)}>×</button>
					</div>
				{/each}
				<button class="btn btn-ghost btn-sm" type="button" onclick={() => addItem('excluded')}>+ add subtree</button>
			</div>
		</div>
		<div class="actions">
			<button class="btn btn-accent btn-sm" onclick={runPart} disabled={busy}>
				{#if busy}<span class="spinner"></span>{/if}
				Save constraints
			</button>
			{#if copyGeneral}
				<button class="btn btn-sm" onclick={copyGeneral} disabled={busy}>{copyLabel ?? 'Copy general constraints'}</button>
			{/if}
			{#if remove}
				<ConfirmAction label="Delete constraints" confirmLabel="Delete" size="sm" onConfirm={reset} icon="🗑" />
			{/if}
		</div>
	{/if}
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		margin-bottom: var(--sp-3);
	}
	.fields {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.lbl {
		font-size: 12.5px;
		font-weight: 600;
	}
	.opt {
		font-weight: 400;
		color: var(--muted);
	}
	.row-cell {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 6px;
	}
	.row-cell .input {
		flex: 1;
		min-width: 0;
	}
	.actions {
		display: flex;
		gap: var(--sp-2);
		margin-top: var(--sp-4);
		flex-wrap: wrap;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
</style>
