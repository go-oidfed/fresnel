<script lang="ts">
	// Unified diff between two audit-log snapshots (before -> after). Both sides
	// are flattened to leaf paths; leaves present on only one side are added or
	// removed, leaves differing on both are shown as removed + added. A missing
	// side is treated as empty, so a creation shows everything added and a
	// deletion everything removed.
	let { before, after }: { before?: unknown; after?: unknown } = $props();

	interface Leaf {
		path: string;
		value: unknown;
	}
	interface Line {
		sign: '-' | '+';
		path: string;
		value: unknown;
	}

	function flatten(v: unknown, path: string, out: Leaf[]): void {
		if (v !== null && typeof v === 'object') {
			if (Array.isArray(v)) {
				v.forEach((x, i) => flatten(x, `${path}[${i}]`, out));
			} else {
				for (const [k, val] of Object.entries(v)) {
					flatten(val, path ? `${path}.${k}` : k, out);
				}
			}
		} else {
			out.push({ path, value: v });
		}
	}

	const lines = $derived.by(() => {
		const a: Leaf[] = [];
		const b: Leaf[] = [];
		flatten(before === undefined || before === null ? {} : before, '', a);
		flatten(after === undefined || after === null ? {} : after, '', b);
		const am = new Map(a.map((x) => [x.path, x.value]));
		const bm = new Map(b.map((x) => [x.path, x.value]));
		const paths = new Set<string>([...am.keys(), ...bm.keys()]);
		const out: Line[] = [];
		for (const p of paths) {
			const hasA = am.has(p);
			const hasB = bm.has(p);
			if (hasA && hasB) {
				if (JSON.stringify(am.get(p)) !== JSON.stringify(bm.get(p))) {
					out.push({ sign: '-', path: p, value: am.get(p) });
					out.push({ sign: '+', path: p, value: bm.get(p) });
				}
			} else {
				out.push(hasA ? { sign: '-', path: p, value: am.get(p) } : { sign: '+', path: p, value: bm.get(p) });
			}
		}
		out.sort((x, y) => x.path.localeCompare(y.path) || (x.sign === '-' ? -1 : 1));
		return out;
	});

	function fmt(v: unknown): string {
		if (v === undefined) return 'undefined';
		return JSON.stringify(v, null, 0) ?? 'null';
	}
</script>

<div class="diff">
	{#if lines.length === 0}
		<p class="muted">No changes between the before and after snapshots.</p>
	{:else}
		<div class="legend">
			<span class="lg add">+ added / changed</span>
			<span class="lg del">− removed</span>
		</div>
		<div class="body">
			{#each lines as l, i (l.sign + l.path + String(i))}
				<div class="l" class:add={l.sign === '+'} class:del={l.sign === '-'}>
					<span class="s">{l.sign}</span><span class="path">{l.path}</span><span class="sep">:</span><span class="val">{fmt(l.value)}</span>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.legend {
		display: flex;
		gap: var(--sp-3);
		font-size: 11px;
		margin-bottom: var(--sp-2);
	}
	.lg.add {
		color: var(--success);
	}
	.lg.del {
		color: var(--error);
	}
	.body {
		font-family: var(--mono);
		font-size: 12px;
		line-height: 1.5;
		background: #00000022;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-2);
		max-height: 420px;
		overflow: auto;
	}
	.l {
		white-space: pre-wrap;
		word-break: break-word;
	}
	.s {
		display: inline-block;
		width: 1ch;
		margin-right: 8px;
		font-weight: 700;
	}
	.path {
		margin-right: 6px;
		opacity: 0.85;
	}
	.sep {
		margin-right: 6px;
	}
	.val {
		color: var(--fg);
	}
	.add {
		color: var(--success);
	}
	.del {
		color: var(--error);
	}
</style>
