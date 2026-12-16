<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import JsonDocEditor from '#lib/components/JsonDocEditor.svelte';
	import {
		subordinateConfigSuggestions,
		subordinateConfigKeyHints,
		subordinateConfigDefaultValueType,
		subordinateConfigArrayItemType
	} from '#lib/editHints.ts';
	import type { SubordinateConfig } from '#lib/api/types.ts';

	async function load(): Promise<SubordinateConfig> {
		return apiFetch<SubordinateConfig>('GET', '/subordinates/config');
	}
	async function save(method: 'PUT' | 'PATCH', doc: unknown): Promise<SubordinateConfig> {
		return apiFetch<SubordinateConfig>(method, '/subordinates/config', { body: doc });
	}
	async function reset(): Promise<void> {
		await apiFetch<void>('DELETE', '/subordinates/config');
	}
</script>

<div class="page">
	<div class="page-header">
		<h1>Subordinate statements config</h1>
		<p class="muted page-desc">Set the general configuration applied to all subordinate statements.</p>
		<a class="btn btn-sm" href="/subordinates">← Subordinates</a>
	</div>
	<JsonDocEditor
		title="General subordinate configuration"
		noun="subordinate configuration"
		load={load}
		save={save}
		remove={reset}
		suggestions={subordinateConfigSuggestions()}
		keyHints={subordinateConfigKeyHints}
		defaultValueType={subordinateConfigDefaultValueType}
		arrayItemType={subordinateConfigArrayItemType}
	/>
	<p class="muted note">
		Statement lifetime, additional claims (+ crit), general constraints and general metadata policies applied to
		subordinate statements. PUT replaces; PATCH merges (RFC 7386); DELETE resets to defaults.
	</p>
</div>

<style>
	.note {
		font-size: 12.5px;
	}
</style>
