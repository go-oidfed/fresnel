<script lang="ts">
	// Checkbox list to pick a set of ids from a pool of named options.
	// Used for trust-mark type / issuer associations: the API reads back the
	// resolved entities (objects) but PATCH expects id arrays, so this maps
	// between the two.
	export interface IdOption {
		id: string | number;
		label: string;
		/** Optional secondary line (e.g. description) shown under the label. */
		sub?: string;
	}
	let { options = [], value = [], onchange }: {
		options: IdOption[];
		value: (string | number)[];
		onchange: (ids: (string | number)[]) => void;
	} = $props();

	function toggle(id: string | number, on: boolean): void {
		onchange(on ? [...value, id] : value.filter((v) => v !== id));
	}
</script>

<div class="list">
	{#if options.length === 0}
		<p class="muted">No options available.</p>
	{:else}
		{#each options as o (o.id)}
			<label class="row">
				<input class="checkbox" type="checkbox" checked={value.includes(o.id)} onchange={(e) => toggle(o.id, e.currentTarget.checked)} />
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
	.row .checkbox {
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
