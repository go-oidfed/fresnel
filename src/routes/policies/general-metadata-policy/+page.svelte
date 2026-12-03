<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import JsonDocEditor from '$lib/components/JsonDocEditor.svelte';
	import type { MetadataPolicy } from '$lib/api/types';

	async function load(): Promise<MetadataPolicy> {
		return apiFetch<MetadataPolicy>('GET', '/subordinates/metadata-policy');
	}
	async function save(method: 'PUT' | 'PATCH', doc: unknown): Promise<MetadataPolicy> {
		return apiFetch<MetadataPolicy>(method, '/subordinates/metadata-policy', { body: doc });
	}
	async function reset(): Promise<void> {
		await apiFetch<void>('DELETE', '/subordinates/metadata-policy');
	}
</script>

<div class="page">
	<div class="page-header">
		<h1>General Metadata Policy</h1>
		<div class="page-actions">
			<a class="btn btn-sm" href="/policies/general-metadata-policy/{'{entityType}'}">Single entity type →</a>
			<a class="btn btn-sm" href="/policies">← Policies</a>
		</div>
	</div>
	<JsonDocEditor
		title="General metadata policies"
		noun="metadata policies"
		load={load}
		save={save}
		remove={reset}
	/>
</div>
