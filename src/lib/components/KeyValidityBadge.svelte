<script lang="ts">
	// Validity badge for a key, derived from its exp/nbf JWK claims.
	import { keyStatus } from '#lib/keyTimes.ts';

	let { exp, nbf }: { exp?: number | null; nbf?: number | null } = $props();
	const status = $derived(keyStatus(exp, nbf));
</script>

{#if status === 'active'}
	<span class="badge badge-success"><span class="dot"></span>active</span>
{:else if status === 'expired'}
	<span class="badge badge-error"><span class="dot"></span>expired</span>
{:else}
	<span class="badge badge-warning"><span class="dot"></span>not yet valid</span>
{/if}
