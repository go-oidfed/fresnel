<script lang="ts">
	// Editor for an "additional claims" object. Reuses the general JSON form
	// editor (per-key type selector + value input driven by the chosen type, with
	// per-node raw JSON), but locks the top level to an object so the type of the
	// additional-claims value itself cannot be changed. Emits the complete object
	// (or null when empty, unless `required`).
	import JsonFormEditor from './JsonFormEditor.svelte';

	let {
		value = null,
		onchange,
		required = false
	}: {
		value: Record<string, unknown> | null | undefined;
		onchange: (v: Record<string, unknown> | null) => void;
		required?: boolean;
	} = $props();

	// Always an object at the root; empty object when no claims yet.
	const rootValue = $derived(value ?? {});

	function emit(v: unknown): void {
		const obj = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
		onchange(Object.keys(obj).length === 0 ? (required ? {} : null) : obj);
	}
</script>

<JsonFormEditor value={rootValue} onchange={emit} lockRootType={true} />
