<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from '$lib/components/ApiErrorBanner.svelte';
	import JsonDocEditor from '$lib/components/JsonDocEditor.svelte';
	import JsonBlock from '$lib/components/JsonBlock.svelte';
	import type { EntityConfigurationConfig } from '$lib/api/types';

	let published = $state<unknown | null>(null);
	let loading = $state(false);
	let error = $state<ApiError | null>(null);

	async function loadPublished(): Promise<void> {
		loading = true;
		error = null;
		try {
			published = await apiFetch<unknown>('GET', '/entity-configuration');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			loading = false;
		}
	}

	async function loadConfig(): Promise<EntityConfigurationConfig> {
		return apiFetch<EntityConfigurationConfig>('GET', '/entity-configuration/config');
	}
	async function saveConfig(method: 'PUT' | 'PATCH', doc: unknown): Promise<EntityConfigurationConfig> {
		return apiFetch<EntityConfigurationConfig>(method, '/entity-configuration/config', { body: doc });
	}
	async function resetConfig(): Promise<void> {
		await apiFetch<void>('DELETE', '/entity-configuration/config');
	}
</script>

<div class="page">
	<div class="page-header">
		<h1>Entity Configuration</h1>
		<div class="page-actions">
			<button class="btn btn-sm" onclick={loadPublished} disabled={loading}>
				{#if loading}<span class="spinner"></span>{/if}
				Refresh published
			</button>
			<a class="btn btn-sm" href="/entity-config/trust-marks">Trust marks in EC →</a>
		</div>
	</div>

	<ApiErrorBanner {error} onDismiss={() => (error = null)} />

	<JsonDocEditor
		title="Settings"
		noun="entity configuration settings"
		load={loadConfig}
		save={saveConfig}
		remove={resetConfig}
	/>

	<div class="card">
		<h2>Published entity configuration</h2>
		{#if published}
			<JsonBlock value={published} />
		{:else}
			<div class="empty">Published document not loaded — click “Refresh published”.</div>
		{/if}
	</div>
</div>
