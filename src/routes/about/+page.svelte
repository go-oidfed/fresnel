<script lang="ts">
	const info = useInfo();
	const auth = useAuth();
	import { useInfo, loadInfo, featureState } from '#lib/api/info.svelte.ts';
	import { FEATURE_LABELS } from '#lib/features.ts';
	import { useAuth } from '#lib/api/auth.svelte.ts';
	import { config } from '#lib/config.svelte.ts';
</script>

<div class="page">
	<div class="page-header">
		<h1>Instance</h1>
		<p class="muted page-desc">Inspect this instance's identity, API version, endpoints, and the caller's privileges.</p>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={() => loadInfo(true).catch(() => {})} disabled={info.loading}>
				{#if info.loading}<span class="spinner"></span>{/if}
				Refresh
			</button>
		</div>
	</div>

	{#if info.error && !info.info}<div class="err">{info.error}</div>{/if}

	{#if info.info}
		<div class="card">
			<h2>Identity</h2>
			<dl class="dl">
				<dt>Software version</dt>
				<dd class="kv-value">{info.info.software_version}</dd>
				<dt>API version</dt>
				<dd class="kv-value">{info.info.api_version}</dd>
				<dt>Connected as</dt>
				<dd class="kv-value">{auth.value?.mode === 'basic' ? `${auth.value.user} (basic)` : auth.value?.mode === 'session' ? `${auth.value.user} (session token)` : `token (${auth.value?.user ?? ''})`}</dd>
				<dt>Deployment</dt>
				<dd class="kv-value">{config().value.endpoint.name}</dd>
				<dt>Base URL</dt>
				<dd class="kv-value">{config().value.endpoint.apiBase}</dd>
				<dt>Privileges</dt>
				<dd class="kv-value">
					{#if info.info.privileges}
						{#each Object.entries(info.info.privileges) as [group, mode]}
							<span class="priv chip"><span class="mono">{group}</span> <span class="priv-mode">{mode}</span></span>
						{/each}
					{:else}
						<span class="muted">not reported — treated as full admin</span>
					{/if}
				</dd>
			</dl>
		</div>

		<div class="card">
			<h2>Feature states</h2>
			<p class="muted">
				States taken from <code>/info</code>: <code>supported</code> = implemented and functional
				on this instance; <code>disabled</code> = implemented by this software version but not
				enabled here; <code>unsupported</code> = not implemented by this software version;
				<code>not reported</code> = absent from /info (an older instance cannot know newer
				features). Unsupported and unreported surfaces are hidden from the UI; disabled
				surfaces are greyed out in the sidebar.
			</p>
			<table class="matrix">
				<thead>
					<tr>
						<th>Feature</th>
						<th>State</th>
						<th>Feature id</th>
					</tr>
				</thead>
				<tbody>
					{#each Object.entries(FEATURE_LABELS) as [feat, label] (feat)}
						<tr>
							<td>{label}</td>
							<td>
								{#if featureState(feat) === 'supported'}
									<span class="badge badge-success"><span class="dot"></span>supported</span>
								{:else if featureState(feat) === 'disabled'}
									<span class="badge"><span class="dot"></span>disabled · not enabled</span>
								{:else if !(feat in (info.info?.features ?? {}))}
									<span class="badge badge-neutral" title="Absent from /info — this instance predates the feature">not reported</span>
								{:else}
									<span class="badge badge-neutral" title="Not implemented by this software version">unsupported</span>
								{/if}
							</td>
							<td class="mono feat">{feat}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<style>
	.err {
		color: var(--error);
		font-family: var(--mono);
	}
	.feat {
		color: var(--muted);
		font-size: 12px;
	}

	.matrix {
		width: 100%;
		border-collapse: collapse;
		margin-top: var(--sp-3);
	}

	.matrix th,
	.matrix td {
		text-align: left;
		padding: 6px 10px;
		border-bottom: 1px solid var(--border);
		font-size: 12.5px;
	}

	.matrix th {
		color: var(--muted);
		font-size: 10.5px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
	}

	.badge-neutral {
		opacity: 0.6;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border: 1px solid var(--border);
		border-radius: 999px;
		padding: 1px 8px;
		font-size: 11.5px;
		margin: 1px 4px 1px 0;
	}
	.chip .priv-mode {
		color: var(--accent);
		font-weight: 650;
	}
</style>
