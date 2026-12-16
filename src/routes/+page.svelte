<script lang="ts">
	const info = useInfo();
	import { useInfo, featureState } from '#lib/api/info.svelte.ts';
	import { FEATURE_LABELS, NAV } from '#lib/features.ts';
	import type { Feature } from '#lib/api/types.ts';
	import { page } from '$app/state';

	// Count within the UI's known feature set (FEATURE_LABELS), the same set the
	// total below is drawn from — so the numbers always reconcile even when
	// /info reports features this build doesn't know about.
	let featCounts = $derived.by(() => {
		const features = Object.keys(FEATURE_LABELS) as Feature[];
		return {
			supported: features.filter((f) => featureState(f) === 'supported').length,
			disabled: features.filter((f) => featureState(f) === 'disabled').length
		};
	});
</script>

<div class="page">
	<div class="page-header">
		<h1>Dashboard</h1>
		<p class="muted page-desc">Overview of this instance — versions, feature support, and quick links to the admin surfaces.</p>
		<div class="page-actions">
			<a class="btn btn-sm" href="/about">Instance details</a>
		</div>
	</div>

	{#if info.loading && !info.info}
		<div class="card"><span class="spinner"></span> <span class="muted">Loading instance info…</span></div>
	{:else if info.info}
		<div class="cards">
			<div class="card stat">
				<div class="k">Software version</div>
				<div class="v mono">{info.info.software_version}</div>
			</div>
			<div class="card stat">
				<div class="k">API version</div>
				<div class="v mono">{info.info.api_version}</div>
			</div>
			<div class="card stat">
				<div class="k">Features</div>
				<div class="v mono">{featCounts.supported} of {Object.keys(FEATURE_LABELS).length} supported</div>
			</div>
		</div>

		<div class="card">
			<h2>Capabilities</h2>
			<div class="feats">
				{#each Object.entries(FEATURE_LABELS) as [feat, label] (feat)}
					{#if featureState(feat) === 'supported'}
						<span class="badge badge-success"><span class="dot"></span>{label}</span>
					{:else if featureState(feat) === 'disabled'}
						<span
							class="badge"
							title="Supported by this software, not enabled on this instance"
						><span class="dot"></span>{label}</span>
					{/if}
				{/each}
			</div>
		</div>

		<div class="card">
			<h2>Quick access</h2>
			<div class="quick">
				{#each NAV as group (group.title)}
					{#each group.items as item (item.href)}
						{#if featureState(item.feature) === 'supported' && item.href !== '/'}
							<a class="qlink card-tight" href={item.href}>
								<span class="qlabel">{item.label}</span>
								<span class="muted">→</span>
							</a>
						{/if}
					{/each}
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: var(--sp-3);
	}
	.stat .k {
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--muted);
		font-weight: 600;
		margin-bottom: var(--sp-1);
	}
	.stat .v {
		font-size: 17px;
		font-weight: 650;
	}
	.feats {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
		margin-top: var(--sp-3);
	}
	.quick {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: var(--sp-2);
		margin-top: var(--sp-3);
	}
	.qlink {
		display: flex;
		justify-content: space-between;
		align-items: center;
		text-decoration: none;
		color: var(--fg);
	}
	.qlink:hover {
		border-color: var(--accent-dim);
		text-decoration: none;
	}
	.qlabel {
		font-size: 13px;
	}
</style>
