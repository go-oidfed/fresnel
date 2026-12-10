<script lang="ts">
	// Syntax-highlighted raw JSON textarea with context-aware key autocomplete.
	// Suggestions come from keyHints(path) — the same per-path schemas used by
	// the guided form — with an optional flat list as fallback. Completion
	// writes the finished text straight to the DOM (caret preservation keeps
	// the textarea uncontrolled until then) and places the caret after the
	// inserted key's closing quote. Fully controlled: every edit re-emits the
	// whole text via onchange; the parent decides when to (re)parse.
	import JsonHighlightTextarea from './JsonHighlightTextarea.svelte';
	import { tick } from 'svelte';

	let {
		value,
		onchange,
		onblur,
		keyHints,
		suggestions = [],
		rows = 12,
		placeholder = ''
	}: {
		value: string;
		onchange: (text: string) => void;
		onblur?: () => void;
		/** Context-aware key suggestions per object path (e.g. "metadata.openid_provider"). */
		keyHints?: (path: string) => string[];
		/** Flat fallback list when keyHints yields nothing. */
		suggestions?: string[];
		rows?: number;
		placeholder?: string;
	} = $props();

	let taEl = $state<HTMLTextAreaElement | null>(null);
	let matches = $state<string[]>([]);
	let selIdx = $state(0);

	/**
	 * Token-tolerant scan of the text up to `pos`: returns the current object
	 * path (object keys, e.g. ["metadata","openid_provider"]) and the unclosed
	 * key string being typed after a `"`, if any. Works on incomplete JSON
	 * while the user is typing.
	 */
	function jsonPrefixAt(s: string, pos: number): { path: string[]; partial: string | null } {
		const stack: { key: string | null }[] = [];
		let pendingKey: string | null = null;
		let partial: string | null = null;
		let i = 0;
		while (i < pos) {
			const c = s[i];
			if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
			if (c === '"') {
				let j = i + 1;
				let val = '';
				while (j < pos) {
					if (s[j] === '\\') { val += s[j + 1] ?? ''; j += 2; continue; }
					if (s[j] === '"') break;
					val += s[j];
					j++;
				}
				if (j >= pos) {
					// string still open at the caret → this is the key being typed
					partial = val;
					break;
				}
				let k = j + 1;
				while (k < pos && (s[k] === ' ' || s[k] === '\t')) k++;
				if (k < pos && s[k] === ':') { pendingKey = val; i = k + 1; continue; }
				i = j + 1;
				continue;
			}
			if (c === '{' || c === '[') { stack.push({ key: pendingKey }); pendingKey = null; i++; continue; }
			if (c === '}' || c === ']') { stack.pop(); pendingKey = null; i++; continue; }
			if (c === ',') { pendingKey = null; i++; continue; }
			i++; // numbers, booleans, null, stray chars
		}
		return { path: stack.filter((f) => f.key).map((f) => f.key!), partial };
	}

	function onEdit(): void {
		const el = taEl;
		const p = el ? jsonPrefixAt(el.value, el.selectionStart) : null;
		const q = p?.partial ?? '';
		if (!q) {
			matches = [];
			return;
		}
		// Context-aware pool from keyHints(path), else the flat list.
		const pool = keyHints && p ? keyHints(p.path.join('.')) || [] : [];
		const list = pool.length > 0 ? pool : suggestions;
		if (!list.length) {
			matches = [];
			return;
		}
		const lq = q.toLowerCase();
		matches = list.filter((s) => s.toLowerCase().startsWith(lq));
		selIdx = 0;
	}

	async function applyMatch(key: string): Promise<void> {
		const el = taEl;
		if (!el) return;
		const pos = el.selectionStart;
		const before = el.value.slice(0, pos);
		const after = el.value.slice(pos);
		const qStart = pos - (/"([^"]*)$/.exec(before)?.[1].length ?? 0);
		const text = `${before.slice(0, qStart)}${key}"${after}`;
		// The textarea is deliberately not value-bound (caret preservation),
		// so write the completion straight to the DOM and sync mark.
		el.value = text;
		onchange(text);
		matches = [];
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
</script>

<div class="rel">
	<JsonHighlightTextarea
		{value}
		bind:ta={taEl}
		{rows}
		{placeholder}
		oninput={(v) => {
			onchange(v);
			onEdit();
		}}
		onkeydown={onKeyDown}
		onblur={() => {
			matches = [];
			onblur?.();
		}}
	/>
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

<style>
	.rel {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1 1 auto;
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
		background: var(--accent);
		color: var(--surface);
	}
	.suggests .opt:hover {
		background: var(--border);
	}
</style>
