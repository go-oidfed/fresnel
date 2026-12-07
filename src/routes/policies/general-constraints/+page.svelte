<script lang="ts">
	import { apiFetch } from '$lib/api/client';
	import JsonDocEditor from '$lib/components/JsonDocEditor.svelte';
	import type { Constraints } from '$lib/api/types';

	async function load(): Promise<Constraints> {
		return apiFetch<Constraints>('GET', '/subordinates/constraints');
	}
	async function save(method: 'PUT' | 'PATCH', doc: unknown): Promise<Constraints> {
		return apiFetch<Constraints>(method, '/subordinates/constraints', { body: doc });
	}
	async function reset(): Promise<void> {
		await apiFetch<void>('DELETE', '/subordinates/constraints');
	}
</script>

<div class="page">
	<div class="page-header">
		<h1>General Constraints</h1>
		<p class="muted page-desc">Set the general constraints applied to all subordinate statements.</p>
	</div>
	<JsonDocEditor title="General constraints" noun="constraints" load={load} save={save} remove={reset} />
	<p class="muted note">
		Constraints applied to subordinate statements: <code>max_path_length</code>, <code>naming_constraints</code>,
		<code>allowed_entity_types</code>.
	</p>
	<p class="muted note">
		These general constraints apply to all subordinates that do not have individual constraints defined.
		Per-subordinate constraints can be defined under <a href="/subordinates">Subordinates</a>.
	</p>
</div>

<style>
	.note {
		font-size: 12.5px;
	}
</style>
