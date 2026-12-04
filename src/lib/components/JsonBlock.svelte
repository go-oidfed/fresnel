<script lang="ts">
	import CopyButton from './CopyButton.svelte';
	let { value, maxHeight }: { value: unknown; maxHeight?: string } = $props();

	const text = $derived(JSON.stringify(value, null, 2) ?? '');
</script>

<div class="jblock">
	<div class="jbar"><CopyButton value={text} label="Copy JSON" /></div>
	<pre class="json" style:max-height={maxHeight}>{text}</pre>
</div>

<style>
	.jblock {
		position: relative;
	}
	.jbar {
		position: absolute;
		top: 4px;
		right: 4px;
		z-index: 1;
	}
	pre.json {
		margin-top: 0;
	}
</style>
