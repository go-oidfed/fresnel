<script lang="ts">
	let {
		total,
		limit,
		offset,
		onPage
	}: { total: number; limit: number; offset: number; onPage: (offset: number) => void } = $props();

	const pageSize = $derived(limit > 0 ? limit : 1);
	const from = $derived(total === 0 ? 0 : offset + 1);
	const to = $derived(Math.min(offset + pageSize, total));
	const lastOffset = $derived(Math.max(0, total - pageSize));
</script>

<div class="pager">
	<span class="muted">
		{from}–{to} of {total}
	</span>
	<button class="btn btn-sm" disabled={offset <= 0} onclick={() => onPage(0)} title="first page">«</button>
	<button class="btn btn-sm" disabled={offset <= 0} onclick={() => onPage(Math.max(0, offset - pageSize))}>‹ prev</button>
	<button class="btn btn-sm" disabled={offset >= lastOffset} onclick={() => onPage(offset + pageSize)}>next ›</button>
	<button class="btn btn-sm" disabled={offset >= lastOffset} onclick={() => onPage(lastOffset)} title="last page">»</button>
</div>

<style>
	.pager {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		justify-content: flex-end;
		font-size: 12.5px;
	}
</style>
