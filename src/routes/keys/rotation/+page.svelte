<script lang="ts">
	// Standalone KMS rotation surface; 404-equivalent when the instance does
	// not report kms_rotation (or kms — rotation implies kms).
	import { hasFeature } from '#lib/api/info.svelte.ts';
	import KmsRotation from '#lib/components/KmsRotation.svelte';
</script>

{#if hasFeature('kms_rotation') && hasFeature('kms')}
	<div class="page">
		<div class="page-header">
			<h1>KMS Rotation</h1>
			<p class="muted page-desc">Plan and execute rotation of this entity's KMS-backed signing keys.</p>
			<a class="btn btn-sm" href="/keys">Back to Keys</a>
		</div>
		<KmsRotation />
	</div>
{:else}
	<div class="page">
		<div class="card notfound">
			<h1>Not available</h1>
			<p class="muted">This instance does not report the <code>kms_rotation</code> feature, so the rotation surface is hidden.</p>
			<a class="btn" href="/keys">Back to Keys</a>
		</div>
	</div>
{/if}

<style>
	.notfound {
		max-width: 560px;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		align-items: flex-start;
		margin: var(--sp-7) auto 0;
	}
</style>
