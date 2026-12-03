<script lang="ts">
	let { value, maxHeight }: { value: unknown; maxHeight?: string } = $props();

	const text = $derived(JSON.stringify(value, null, 2) ?? '');
</script>

<pre class="json" style:max-height={maxHeight}>{text}</pre>
