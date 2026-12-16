<script lang="ts">
	import { page } from '$app/state';
	import { apiFetch } from '#lib/api/client.ts';
	import JsonDocEditor from '#lib/components/JsonDocEditor.svelte';
	import { policySuggestions, policyKeyHints, policyDefaultValueType, policyArrayItemType } from '#lib/editHints.ts';
	import type { MetadataPolicy } from '#lib/api/types.ts';

	const entityType = $derived(String(page.params.entityType));
	const path = $derived(`/subordinates/metadata-policy/${encodeURIComponent(entityType)}`);

	// The spec does not define GET for .../metadata-policy/{entityType}; load the
	// single entity type's policy from the general document instead.
	async function load(): Promise<Record<string, unknown>> {
		const general = await apiFetch<MetadataPolicy>('GET', '/subordinates/metadata-policy');
		return (general?.[entityType] as Record<string, unknown> | undefined) ?? {};
	}
	async function save(method: 'PUT' | 'PATCH', doc: unknown): Promise<Record<string, unknown>> {
		return apiFetch<Record<string, unknown>>('PUT', path, { body: doc });
	}
</script>

<div class="page">
	<div class="page-header">
		<h1>Metadata Policy · <span class="mono">{entityType}</span></h1>
		<p class="muted page-desc">Set the general metadata policy applied to <span class="mono">{entityType}</span> subordinates.</p>
		<div class="page-actions">
			<a class="btn btn-sm" href="/policies/general-metadata-policy">← All entity types</a>
		</div>
	</div>
	<JsonDocEditor
		title={`Policies for ${entityType}`}
		noun={`metadata policy for ${entityType}`}
		load={load}
		save={save}
		reloadKey={entityType}
		suggestions={policySuggestions()}
		keyHints={policyKeyHints}
		defaultValueType={policyDefaultValueType}
		arrayItemType={policyArrayItemType}
	/>
	<p class="muted note">
		This surface exists when the instance reports <code>general_metadata_policy_entity_type</code>: the route is
		<code>PUT /subordinates/metadata-policy/{'{entityType}'}</code> (replace all policies for the entity type). The
		editor preloads the current value from the general policies document.
	</p>
</div>

<style>
	.note {
		font-size: 12.5px;
	}
</style>
