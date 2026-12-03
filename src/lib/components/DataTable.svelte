<script lang="ts">
	import type { Snippet } from 'svelte';

	export interface Column {
		key: string;
		label: string;
		class?: string;
	}

	let {
		columns,
		rows,
		rowKey = 'id',
		onRowClick,
		empty = 'No rows.',
		cell
	}: {
		columns: Column[];
		rows: unknown[];
		rowKey?: string;
		onRowClick?: (row: unknown) => void;
		empty?: string;
		cell?: Snippet<[column: Column, row: unknown, index: number]>;
	} = $props();

	function cellValue(row: unknown, key: string): string {
		const v = (row as Record<string, unknown>)?.[key];
		if (v === undefined || v === null) return '—';
		if (typeof v === 'object') {
			const s = JSON.stringify(v);
			return s.length > 120 ? s.slice(0, 117) + '…' : s;
		}
		return String(v);
	}
</script>

{#if rows.length === 0}
	<div class="empty">{empty}</div>
{:else}
	<div class="wrap">
		<table class="data">
			<thead>
				<tr>
					{#each columns as c (c.key)}
						<th class:num={c.class === 'num'}>{c.label}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row, i (String((row as Record<string, unknown>)?.[rowKey] ?? i))}
					<tr
						class:clickable={!!onRowClick}
						onclick={onRowClick ? () => onRowClick(row) : undefined}
					>
						{#each columns as c (c.key)}
							<td class:num={c.class === 'num'}>
								{#if cell}
									{@render cell(c, row, i)}
								{:else}
									<span title={cellValue(row, c.key)}>{cellValue(row, c.key)}</span>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<style>
	.wrap {
		overflow-x: auto;
		border: 1px solid var(--border);
		border-radius: var(--r);
		background: var(--surface);
	}
	.wrap :global(table.data) {
		min-width: 100%;
	}
	td span {
		word-break: break-word;
	}
</style>
