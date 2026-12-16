<script lang="ts">
	import { hasFeature } from '#lib/api/info.svelte.ts';
	import type { Snippet } from 'svelte';

	let { feature, children }: { feature: string | undefined | null; children?: Snippet } = $props();
</script>

{#if hasFeature(feature)}
	{@render children?.()}
{/if}
