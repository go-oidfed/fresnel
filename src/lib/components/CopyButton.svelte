<script lang="ts">
	let { value, label = 'Copy' }: { value: string; label?: string } = $props();
	let copied = $state(false);
	let busy = $state(false);

	async function copy(): Promise<void> {
		busy = true;
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			/* clipboard unavailable (e.g. non-secure context); fall through */
		} finally {
			busy = false;
		}
	}
</script>

<button class="btn btn-sm" type="button" onclick={copy} disabled={busy} title="Copy to clipboard">
	{copied ? 'Copied ✓' : label}
</button>
