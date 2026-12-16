<script lang="ts">
	import { apiFetch } from '#lib/api/client.ts';
	import ConstraintsEditor, { type ConstraintsDoc } from '#lib/components/ConstraintsEditor.svelte';
	import type { Constraints } from '#lib/api/types.ts';

	async function load(): Promise<ConstraintsDoc> {
		const c = await apiFetch<Constraints | null>('GET', '/subordinates/constraints');
		return {
			max_path_length: c?.max_path_length,
			allowed_entity_types: c?.allowed_entity_types ?? [],
			permitted: c?.naming_constraints?.permitted ?? [],
			excluded: c?.naming_constraints?.excluded ?? []
		};
	}
	async function save(doc: Record<string, unknown>): Promise<unknown> {
		return apiFetch('PUT', '/subordinates/constraints', { body: doc });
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
	<ConstraintsEditor title="General constraints" {load} {save} remove={reset} />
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
