<script lang="ts">
	// Single-select list of id options rendered as radios (e.g. picking an
	// existing trust mark owner), each showing label + optional description.
	import type { IdOption } from './IdChecklist.svelte';
	let { options = [], value = null, onchange, allowNone = false }: {
		options: IdOption[];
		value: string | number | null;
		onchange: (id: string | number | null) => void;
		allowNone?: boolean;
	} = $props();
</script>

<div class="list">
	{#if options.length === 0}
		<p class="muted">No options available.</p>
	{:else}
		{#if allowNone}
			<label class="row">
				<input class="radio" type="radio" name="pick" checked={value === null} onchange={() => onchange(null)} />
				<span class="label"><span class="mono muted">— none —</span></span>
			</label>
		{/if}
		{#each options as o (o.id)}
			<label class="row">
				<input class="radio" type="radio" name="pick" checked={value === o.id} onchange={() => onchange(o.id)} />
				<span class="label">
					<span class="mono">{o.label}</span>
					{#if o.sub}<span class="sub">{o.sub}</span>{/if}
				</span>
			</label>
		{/each}
	{/if}
</div>

<style>
	.list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 6px 16px;
		max-height: min(40vh, 280px);
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-2);
	}
	.row {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		font-size: 12.5px;
		min-width: 0;
	}
	.row .radio {
		margin-top: 2px;
		accent-color: var(--accent);
	}
	.label {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.label .mono {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub {
		font-size: 11px;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
