<script lang="ts">
	import type { ApiError } from '#lib/api/errors.ts';

	let { error, onDismiss }: { error: ApiError | string | null; onDismiss?: () => void } = $props();

	function text(): string {
		if (!error) return '';
		if (typeof error === 'string') return error;
		const parts: string[] = [];
		if (error.code) parts.push(error.code);
		if (error.description) parts.push(error.description);
		if (!parts.length) parts.push(`HTTP ${error.status}`);
		return parts.join(' — ');
	}
</script>

{#if error}
	<div class="banner" role="alert">
		<span class="msg">{text()}</span>
		{#if onDismiss}
			<button class="dismiss btn btn-ghost btn-sm" onclick={onDismiss} aria-label="dismiss">✕</button>
		{/if}
	</div>
{/if}

<style>
	.banner {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--sp-2);
		background: #ff5c5c1a;
		border: 1px solid #ff5c5c55;
		color: var(--error);
		border-radius: var(--r-sm);
		padding: 8px 12px;
		font-size: 13px;
		font-family: var(--mono);
		word-break: break-word;
	}
	.dismiss {
		flex: none;
	}
</style>
