<script lang="ts">
	// Renders entity types as human-readable badges (see lib/entityTypes.ts).
	import { entityTypeLabel } from '#lib/entityTypes.ts';

	let { types }: { types?: string[] | null } = $props();
</script>

{#if types && types.length}
	<span class="badges">
		{#each types as t (t)}
			<span class="badge" title={t}>{entityTypeLabel(t)}</span>
		{/each}
	</span>
{:else}
	<span class="muted">—</span>
{/if}

<style>
	.badges {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
	}
</style>
