<script lang="ts">
	// Syntax-highlighted JSON textarea. A highlighted <pre> sits behind a
	// transparent <textarea> of identical metrics; the textarea handles
	// editing/caret, the <pre> shows the colors. Scroll is synced from the
	// textarea to the <pre>.
	//
	// The textarea is deliberately NOT value-bound: a $effect only writes the
	// element's value when it differs from `value`, so normal typing preserves
	// the caret (no jump-to-end) while external changes (reload, revert,
	// autocomplete) still land. `value` in, `oninput(value)` out.
	import { highlightJson } from '#lib/highlight-json.ts';

	let {
		value = '',
		oninput,
		placeholder = '',
		rows = 10,
		onkeydown,
		onblur,
		ta = $bindable()
	}: {
		value: string;
		oninput?: (v: string) => void;
		placeholder?: string;
		rows?: number;
		onkeydown?: (e: KeyboardEvent) => void;
		onblur?: () => void;
		ta?: HTMLTextAreaElement | null;
	} = $props();

	let preEl: HTMLPreElement;

	const html = $derived(highlightJson(value));

	$effect(() => {
		if (ta && ta.value !== value) ta.value = value;
	});

	function sync(e: { currentTarget: EventTarget & HTMLTextAreaElement }): void {
		preEl.scrollTop = e.currentTarget.scrollTop;
		preEl.scrollLeft = e.currentTarget.scrollLeft;
	}
</script>

<div class="hlwrap">
	<pre class="hl" bind:this={preEl} aria-hidden="true">{@html html}</pre>
	<textarea
		bind:this={ta}
		class="ta"
		{rows}
		{placeholder}
		spellcheck="false"
		oninput={() => oninput?.(ta?.value ?? '')}
		onscroll={sync}
		{onkeydown}
		{onblur}
	></textarea>
</div>

<style>
	.hlwrap {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.hl,
	.ta {
		font-family: var(--mono);
		font-size: 12px;
		line-height: 1.5;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		white-space: pre-wrap;
		overflow-wrap: break-word;
		word-break: break-word;
		margin: 0;
		box-sizing: border-box;
	}
	.hl {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		overflow: hidden;
		pointer-events: none;
		color: var(--fg);
		background: var(--surface-2);
	}
	.ta {
		position: relative;
		display: block;
		width: 100%;
		flex: 1 1 auto;
		min-height: 40px;
		background: transparent;
		color: transparent;
		caret-color: var(--fg);
		overflow: auto;
	}
	.ta::placeholder {
		color: var(--muted);
		opacity: 1;
	}
	.ta::selection {
		background: color-mix(in srgb, var(--accent) 30%, transparent);
	}

	:global(.j-k) { color: #7ee787; }
	:global(.j-s) { color: #a5d6ff; }
	:global(.j-n) { color: #ffab70; }
	:global(.j-b) { color: #ff7b72; }
	:global(.j-p) { color: var(--muted); }
</style>
