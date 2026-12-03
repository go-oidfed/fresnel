<script lang="ts">
	// Colored badge for entity/instance/audit status values.
	let { status, label }: { status: string | null | undefined; label?: string } = $props();

	const TEXT: Record<string, string> = {
		active: 'active',
		success: 'success',
		blocked: 'blocked',
		pending: 'pending',
		inactive: 'inactive',
		revoked: 'revoked',
		expired: 'expired',
		error: 'error',
		none: 'none',
		system: 'system',
		basic: 'basic'
	};

	const KIND: Record<string, string> = {
		active: 'badge-success',
		success: 'badge-success',
		blocked: 'badge-error',
		pending: 'badge-warning',
		inactive: 'badge-accent',
		revoked: 'badge-error',
		expired: 'badge-accent',
		error: 'badge-error',
		none: 'badge-accent',
		system: 'badge-accent',
		basic: 'badge-accent'
	};
</script>

{#if status != null && status !== ''}
	<span class="badge {KIND[status] ?? 'badge-accent'}">
		<span class="dot"></span>{label ?? TEXT[status] ?? status}
	</span>
{/if}
