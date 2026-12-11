<script lang="ts">
	// Guided (form) JSON editor. The value is rendered as a structured form
	// (via JsonValueEditor) with per-node type selectors and per-node "JSON"
	// raw editing on each object/array. Whole-document raw JSON with
	// context-aware key suggestions lives in JsonDocEditor — this component is
	// deliberately form-only (the two raw toggles were a duplicate).
	// Controlled: every edit emits a complete new value via onchange.
	import JsonValueEditor from './JsonValueEditor.svelte';

	let {
		value,
		onchange,
		title,
		schema,
		keyHints,
		defaultValueType,
		arrayItemType,
		lockRootType = false
	}: {
		value: unknown;
		onchange: (v: unknown) => void;
		title?: string;
		/** Optional shape hint for the guided form: closed object and known/required keys. */
		schema?: { closed?: boolean; fields?: { key: string; required?: boolean; type?: import('../json-type').JsonType; helper?: string; enum?: string[] }[] };
		/** Context-aware key suggestions for adding keys at a path (e.g. "metadata.federation_entity"). */
		keyHints?: (path: string) => string[];
		/** Default type for a newly added key at a path. */
		defaultValueType?: (path: string, key: string) => import('../json-type').JsonType;
		/** Element type to use when adding an item to an array at a path. */
		arrayItemType?: (path: string) => import('../json-type').JsonType;
		/** Lock the top-level node to an object (see JsonValueEditor). */
		lockRootType?: boolean;
	} = $props();
</script>

<div class="jfed">
	{#if title}
		<div class="bar">
			<span class="bar-title">{title}</span>
		</div>
	{/if}
	<div class="formwrap">
		<JsonValueEditor {value} {onchange} known={schema?.fields} closed={schema?.closed} {keyHints} {defaultValueType} {arrayItemType} {lockRootType} />
	</div>
</div>

<style>
	.jfed {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.bar {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.bar-title {
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.formwrap {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
</style>
