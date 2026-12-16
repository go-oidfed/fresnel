<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import JsonDocEditor from '#lib/components/JsonDocEditor.svelte';
	import {
		entityTypedPolicySuggestions,
		entityTypedPolicyKeyHints,
		entityTypedPolicyDefaultValueType,
		entityTypedPolicyArrayItemType
	} from '#lib/editHints.ts';
	import type { MetadataPolicy } from '#lib/api/types.ts';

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
		<p class="muted page-desc">Set the general metadata policy applied to subordinates that do not define their own.</p>
	</div>
	<JsonDocEditor
		title="General metadata policies"
		noun="metadata policies"
		load={load}
		save={save}
		remove={reset}
		suggestions={entityTypedPolicySuggestions()}
		keyHints={entityTypedPolicyKeyHints}
		defaultValueType={entityTypedPolicyDefaultValueType}
		arrayItemType={entityTypedPolicyArrayItemType}
	/>
	<p class="muted note">
		This general policy applies to all subordinates that do not have an individual policy defined.
		Per-subordinate policies can be defined under <a href="/subordinates">Subordinates</a>.
	</p>
</div>

<style>
	.note {
		font-size: 12.5px;
	}
</style>
