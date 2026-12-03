<script lang="ts">
	// Inline confirm for destructive/side-effecting actions. Optionally collects
	// an X-Audit-Message value passed to onConfirm.
	let {
		label,
		onConfirm,
		confirmLabel = 'Confirm',
		size,
		className = '',
		audit = false,
		busy = false,
		icon = '✕'
	}: {
		label: string;
		onConfirm: (auditMessage?: string) => void | Promise<void>;
		confirmLabel?: string;
		size?: 'sm' | 'lg';
		className?: string;
		audit?: boolean;
		busy?: boolean;
		icon?: string;
	} = $props();

	let open = $state(false);
	let auditMsg = $state('');
	let error = $state<string | null>(null);

	let cls = $derived(
		['btn', size === 'sm' ? 'btn-sm' : '', className || 'btn-danger'].filter(Boolean).join(' ')
	);

	async function confirm(): Promise<void> {
		error = null;
		try {
			await onConfirm(audit ? auditMsg.trim() || undefined : undefined);
			open = false;
			auditMsg = '';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}
</script>

{#if !open}
	<button class={cls} onclick={() => (open = true)}>
		<span aria-hidden="true">{icon}</span>{label}
	</button>
{:else}
	<span class="confirm row">
		<span class="prompt">Really {label.toLowerCase()}?</span>
		{#if audit}
			<input
				class="input audit"
				placeholder="X-Audit-Message (optional)"
				bind:value={auditMsg}
				maxlength="1000"
			/>
		{/if}
		<button class="btn btn-sm" onclick={() => (open = false)} disabled={busy}>Cancel</button>
		<button class="btn btn-sm btn-danger" onclick={confirm} disabled={busy}>
			{#if busy}<span class="spinner"></span>{/if}
			{confirmLabel}
		</button>
	</span>
	{#if error}
		<div class="err">{error}</div>
	{/if}
{/if}

<style>
	.row {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		flex-wrap: wrap;
	}
	.prompt {
		color: var(--warning);
		font-size: 13px;
	}
	.audit {
		width: 260px;
	}
	.err {
		color: var(--error);
		font-size: 12.5px;
		font-family: var(--mono);
		margin-top: var(--sp-1);
	}
</style>
