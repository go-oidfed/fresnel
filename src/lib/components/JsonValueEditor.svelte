<script lang="ts">
	import JsonValueEditor from './JsonValueEditor.svelte';
	import type { JsonType } from '../json-type';
	// Recursive, structure-driven editor for a single JSON value. Objects render
	// as keyed rows, arrays as indexed rows, scalars as typed inputs. Every
	// object/array/scalar carries a compact type selector so the data type of
	// any value can be changed; adding array items reuses the existing element
	// type; adding object keys picks a type (context-aware via defaultValueType)
	// with key suggestions (via keyHints). Any object/array subtree can also be
	// edited as raw JSON via its "JSON" toggle. Fully controlled: each edit emits
	// a complete new value via onchange.

	let {
		value,
		onchange,
		depth = 0,
		known,
		closed = false,
		path = '',
		keyHints,
		defaultValueType,
		arrayItemType,
		lockRootType = false
	}: {
		value: unknown;
		onchange: (v: unknown) => void;
		depth?: number;
		known?: { key: string; required?: boolean; type?: JsonType; helper?: string; enum?: string[] }[];
		closed?: boolean;
		path?: string;
		/** Context-aware key suggestions for adding keys at a given path. */
		keyHints?: (path: string) => string[];
		/** Default type for a newly added key at a path. */
		defaultValueType?: (path: string, key: string) => JsonType;
		/** Element type to use when adding an item to an array at a path. */
		arrayItemType?: (path: string) => JsonType;
		/** Lock the top-level node to an object: hide its type selector and refuse
		 *  non-object raw input, so the data type of the whole value cannot change. */
		lockRootType?: boolean;
	} = $props();
	const rootLocked = $derived(lockRootType && depth === 0);

	let raw = $state(false);
	let rawText = $state('');
	let rawErr = $state<string | null>(null);

	let newKey = $state('');
	let newKeyType = $state('');
	let newKeyValue = $state('');

	// For closed objects: the known optional keys that are currently absent
	// (removed), which may be re-added — the only additions a closed object allows.
	let availableKnown = $derived.by(() => {
		if (!known) return [];
		const o = isObj(value) ? value : {};
		return known.filter((f) => !(f.key in o));
	});

	function isObj(v: unknown): v is Record<string, unknown> {
		return !!v && typeof v === 'object' && !Array.isArray(v);
	}
	function isArr(v: unknown): v is unknown[] {
		return Array.isArray(v);
	}

	function typeOf(v: unknown): JsonType {
		if (v === null || v === undefined) return 'null';
		if (Array.isArray(v)) return 'array';
		if (typeof v === 'object') return 'object';
		if (typeof v === 'number') return 'number';
		if (typeof v === 'boolean') return 'boolean';
		return 'string';
	}
	function blankOf(t: JsonType): unknown {
		switch (t) {
			case 'object': return {};
			case 'array': return [];
			case 'number': return 0;
			case 'boolean': return false;
			case 'null': return null;
			default: return '';
		}
	}
	function req(key: string): boolean {
		return !!known?.find((f) => f.key === key)?.required;
	}
	function knownType(key: string): JsonType | null {
		return known?.find((f) => f.key === key)?.type ?? null;
	}
	function knownHelper(key: string): string | undefined {
		return known?.find((f) => f.key === key)?.helper;
	}
	function knownEnum(key: string): string[] | undefined {
		return known?.find((f) => f.key === key)?.enum;
	}
	function orderedEntries(o: Record<string, unknown>): [string, unknown][] {
		const keys = Object.keys(o);
		if (!known) return Object.entries(o);
		const knownSet = new Set(known.map((f) => f.key));
		const out: [string, unknown][] = [];
		for (const f of known) if (keys.includes(f.key)) out.push([f.key, o[f.key]]);
		for (const k of keys) if (!knownSet.has(k)) out.push([k, o[k]]);
		return out;
	}
	function childPath(k: string): string {
		return path ? `${path}.${k}` : k;
	}

	const hintListId = $derived(`hints-${path || 'root'}`);

	// Keys already present must not be suggested nor re-added (no duplicates).
	const availableHints = $derived.by(() => {
		const base = keyHints?.(path) ?? [];
		if (!base.length) return [];
		const o = isObj(value) ? value : {};
		return base.filter((s) => !(s in o));
	});

	function reopenRaw(): void {
		rawText = JSON.stringify(value ?? null, null, 2) ?? '';
		rawErr = null;
	}
	function applyRaw(): void {
		const t = rawText.trim();
		if (t === '') {
			raw = false;
			return;
		}
		try {
			const parsed = JSON.parse(t);
			if (rootLocked && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
				rawErr = 'root must be a JSON object';
				return;
			}
			onchange(parsed);
			raw = false;
			rawErr = null;
		} catch (e) {
			rawErr = e instanceof Error ? e.message : String(e);
		}
	}

	// object editing
	function removeKey(k: string): void {
		const o = { ...(value as Record<string, unknown>) };
		delete o[k];
		onchange(o);
	}
	/** Infer a JSON type from the text someone typed into the add-key value input. */
	function inferType(text: string): JsonType | null {
		const t = text.trim();
		if (!t) return null;
		const c = t[0];
		if (c === '{') return 'object';
		if (c === '[') return 'array';
		if (t === 'null') return 'null';
		if (t === 'true' || t === 'false') return 'boolean';
		if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) return 'number';
		return 'string';
	}
	function addKey(): void {
		const k = newKey.trim();
		if (!k) return;
		// no duplicates: refuse to overwrite an existing key
		if (isObj(value) && k in value) {
			newKey = '';
			return;
		}
		const explicit = (newKeyType || '') as JsonType | '';
		const t = explicit || inferType(newKeyValue) || knownType(k) || defaultValueType?.(path, k) || 'string';
		let v: unknown;
		if (explicit) {
			v = blankOf(t);
		} else {
			// auto: use the typed value when possible (valid JSON → as-is, else string)
			const typed = newKeyValue.trim();
			if (typed) {
				try {
					v = JSON.parse(typed);
				} catch {
					v = typed;
				}
			} else {
				v = blankOf(t);
			}
		}
		const o = { ...(value as Record<string, unknown>) };
		o[k] = v;
		onchange(o);
		newKey = '';
		newKeyType = '';
		newKeyValue = '';
	}

	// array editing
	function removeAt(i: number): void {
		const a = [...(value as unknown[])];
		a.splice(i, 1);
		onchange(a);
	}
	function addItem(): void {
		const arr = value as unknown[];
		const t =
			arr.length && typeOf(arr[arr.length - 1]) !== 'null'
				? typeOf(arr[arr.length - 1])
				: (arrayItemType?.(path) || defaultValueType?.(path, '') || 'object');
		onchange([...arr, blankOf(t)]);
	}
</script>

{#snippet typeSel(current: JsonType, onPick: (t: JsonType) => void)}
	<select class="type-sel" value={current} onchange={(e) => onPick((e.currentTarget as HTMLSelectElement).value as JsonType)}>
		<option value="object">object</option>
		<option value="array">array</option>
		<option value="string">string</option>
		<option value="number">number</option>
		<option value="boolean">boolean</option>
		<option value="null">null</option>
	</select>
{/snippet}

{#snippet addTypeSel()}
	<select class="type-sel" bind:value={newKeyType}>
		<option value="">auto</option>
		<option value="object">object</option>
		<option value="array">array</option>
		<option value="string">string</option>
		<option value="number">number</option>
		<option value="boolean">boolean</option>
		<option value="null">null</option>
	</select>
{/snippet}

{#if isObj(value) || ((value === null || value === undefined) && (closed || known || rootLocked))}
	<div class="obj">
		<div class="head">
			<span class="kicker">object</span>
			{#if !rootLocked}
				{@render typeSel(typeOf({}), (t) => onchange(blankOf(t)))}
			{/if}
			{#if raw}
				<button type="button" class="link" onclick={applyRaw}>Apply JSON</button>
			{:else}
				<button type="button" class="link" onclick={() => { reopenRaw(); raw = true; }}>JSON</button>
			{/if}
		</div>
		{#if raw}
			<textarea class="raw" rows="4" bind:value={rawText} onblur={applyRaw}></textarea>
			{#if rawErr}<div class="err">{rawErr}</div>{/if}
		{:else}
			{#each orderedEntries(value ?? {}) as [k, v] (k)}
				<div class="row">
					<div class="key" title={knownHelper(k) ?? k}>{k}{#if req(k)}<span class="req">*</span>{/if}</div>
					<div class="val">
						{#if knownEnum(k)}
							{@const opts = knownEnum(k) ?? []}
							{@const cur = typeof v === 'string' ? v : ''}
							<select
								class="select"
								value={cur}
								onchange={(e) => onchange({ ...(value as Record<string, unknown>), [k]: (e.currentTarget as HTMLSelectElement).value })}
							>
								<option value="">— none —</option>
								{#each opts as en (en)}
									<option value={en}>{en}</option>
								{/each}
							</select>
						{:else}
							<JsonValueEditor value={v} onchange={(nv) => onchange({ ...(value as Record<string, unknown>), [k]: nv })} depth={depth + 1} path={childPath(k)} {keyHints} {defaultValueType} {arrayItemType} />
						{/if}
					</div>
					{#if !req(k)}
						<button type="button" class="x" title={`Remove ${k}`} onclick={() => removeKey(k)}>×</button>
					{/if}
				</div>
			{/each}
			{#if !closed}
				<div class="addrow">
					<input class="input" list={hintListId} placeholder="new key" bind:value={newKey} />
					{@render addTypeSel()}
					<input class="input mono" placeholder="value (auto type)" bind:value={newKeyValue} />
					<button type="button" class="btn btn-ghost btn-sm" onclick={addKey}>add</button>
					{#if availableHints.length}
						<datalist id={hintListId}>
							{#each availableHints as s (s)}<option value={s}></option>{/each}
						</datalist>
					{/if}
				</div>
			{:else if availableKnown.length > 0}
				<div class="addrow">
					<select class="input" bind:value={newKey}>
						<option value="">add allowed key…</option>
						{#each availableKnown as f (f.key)}<option value={f.key}>{f.key}</option>{/each}
					</select>
					{@render addTypeSel()}
					<input class="input mono" placeholder="value (auto type)" bind:value={newKeyValue} />
					<button type="button" class="btn btn-ghost btn-sm" onclick={addKey}>add</button>
				</div>
			{/if}
		{/if}
	</div>
{:else if isArr(value)}
	<div class="arr">
		<div class="head">
			<span class="kicker">array</span>
			{@render typeSel(typeOf([]), (t) => onchange(blankOf(t)))}
			{#if raw}
				<button type="button" class="link" onclick={applyRaw}>Apply JSON</button>
			{:else}
				<button type="button" class="link" onclick={() => { reopenRaw(); raw = true; }}>JSON</button>
			{/if}
		</div>
		{#if raw}
			<textarea class="raw" rows="4" bind:value={rawText} onblur={applyRaw}></textarea>
			{#if rawErr}<div class="err">{rawErr}</div>{/if}
		{:else}
			{#each value as item, i (i)}
				<div class="arow">
					<span class="idx">{i}</span>
					<div class="val">
						<JsonValueEditor value={item} onchange={(nv) => { const a = [...(value as unknown[])]; a[i] = nv; onchange(a); }} depth={depth + 1} path={childPath(String(i))} {keyHints} {defaultValueType} {arrayItemType} />
					</div>
					<button type="button" class="x" title="Remove item" onclick={() => removeAt(i)}>×</button>
				</div>
			{/each}
			<div class="addrow">
				<button type="button" class="btn btn-ghost btn-sm" onclick={addItem}>+ add item</button>
			</div>
		{/if}
	</div>
{:else}
	<div class="scalar">
		{@render typeSel(typeOf(value), (t) => onchange(blankOf(t)))}
		{#if value === true || value === false}
			<label class="bool">
				<input class="checkbox" type="checkbox" checked={value === true} onchange={(e) => onchange((e.currentTarget as HTMLInputElement).checked)} />
				<span class="mono">{value === true ? 'true' : 'false'}</span>
			</label>
		{:else if typeof value === 'number'}
			<input class="input mono" type="number" value={value} onchange={(e) => { const t = (e.currentTarget as HTMLInputElement).value; const n = Number(t); onchange(t.trim() === '' || Number.isNaN(n) ? null : n); }} />
		{:else}
			<input class="input mono" placeholder={value === null || value === undefined ? 'null' : ''} value={value === null || value === undefined ? '' : (value as string)} onchange={(e) => onchange((e.currentTarget as HTMLInputElement).value)} />
		{/if}
	</div>
{/if}

<style>
	.obj,
	.arr {
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		background: #00000012;
		padding: 6px 8px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 2px 0;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.kicker {
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.6px;
		color: var(--muted);
		font-weight: 650;
	}
	.link {
		background: none;
		border: none;
		color: var(--accent);
		cursor: pointer;
		font-size: 11px;
		padding: 0;
	}
	.type-sel {
		background: var(--surface);
		color: var(--muted);
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		font-size: 10px;
		font-family: var(--mono);
		padding: 1px 2px;
		width: auto;
	}
	.row {
		display: grid;
		grid-template-columns: var(--keyw, 170px) 1fr 24px;
		gap: 8px;
		align-items: center;
		padding: 2px 0;
	}
	.arow {
		display: grid;
		grid-template-columns: 34px 1fr 24px;
		gap: 8px;
		align-items: center;
		padding: 2px 0;
	}
	.arr .addrow {
		grid-template-columns: auto;
		justify-content: start;
	}
	.key {
		font-family: var(--mono);
		font-size: 12px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.req {
		color: var(--error);
		margin-left: 2px;
	}
	.idx {
		font-family: var(--mono);
		font-size: 11px;
		color: var(--muted);
	}
	.val {
		min-width: 0;
	}
	.val :global(.input) {
		width: 100%;
	}
	.x {
		background: none;
		border: none;
		color: var(--muted);
		cursor: pointer;
		font-size: 14px;
		line-height: 1;
		padding: 2px 4px;
		justify-self: end;
	}
	.x:hover {
		color: var(--error);
	}
	.addrow {
		display: grid;
		grid-template-columns: var(--keyw, 170px) auto 1fr auto;
		gap: 8px;
		margin-top: 4px;
		align-items: center;
	}
	.addrow .input {
		padding: 3px 8px;
		font-size: 12px;
		width: 100%;
	}
	.raw {
		width: 100%;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		color: var(--fg);
		font-family: var(--mono);
		font-size: 12px;
		padding: 6px;
		resize: vertical;
	}
	.err {
		color: var(--error);
		font-size: 11px;
		font-family: var(--mono);
	}
	.scalar {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.scalar .input {
		flex: 1;
		min-width: 0;
	}
	.bool {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
</style>
