<script lang="ts">
	import type { Snippet } from 'svelte';

	export interface KvRow {
		label: string;
		value?: unknown;
	}

	let { rows, cell }: { rows: KvRow[]; cell?: Snippet<[value: unknown, label: string]> } = $props();

	function fmt(v: unknown): string {
		if (v === undefined || v === null) return '—';
		if (typeof v === 'object') {
			const s = JSON.stringify(v);
			if (s == null) return '—';
			return s.length > 160 ? s.slice(0, 157) + '…' : s;
		}
		return String(v);
	}
</script>

<dl class="dl">
	{#each rows as r (r.label)}
		<dt>{r.label}</dt>
		<dd>
			{#if cell}
				{@render cell(r.value, r.label)}
			{:else}
				<span class="kv-value" title={fmt(r.value)}>{fmt(r.value)}</span>
			{/if}
		</dd>
	{/each}
</dl>
