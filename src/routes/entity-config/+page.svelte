<script lang="ts">
	import { onMount } from 'svelte';
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from '#lib/components/ApiErrorBanner.svelte';
	import JsonDocEditor from '#lib/components/JsonDocEditor.svelte';
	import JsonBlock from '#lib/components/JsonBlock.svelte';
	import { METADATA_SCHEMA, METADATA_TYPES } from '#lib/metadata-schema.ts';
	import type { FieldSchema } from '#lib/metadata-schema.ts';
	import type { EntityConfigurationConfig } from '#lib/api/types.ts';

	// Root entity configuration fields (mirrors lighthouse EntityConfigurationConfig).
	const EC_FIELDS: Record<string, FieldSchema> = {
		lifetime: { t: 'number' },
		additional_claims: { t: 'object' },
		crit: { t: 'array', items: { t: 'string' } },
		metadata: { t: 'object' },
		trust_marks: { t: 'array', items: { t: 'object' } }
	};

	// Known JSON keys offered as autocomplete in the settings editor (fallback
	// when the path-aware keyHints return nothing).
	const EC_KEYS = ['lifetime', 'additional_claims', 'crit', 'metadata', 'trust_marks', ...METADATA_TYPES];

	// Path-aware guided-form hints derived from the go-oidfed metadata types
	// (see scripts/gen-metadata-schema.mjs). Entity-type keys under metadata
	// default to objects; known fields get their declared type (e.g. contacts
	// is an array, lifetime a number).
	function ecSchemaAt(path: string): Record<string, FieldSchema> | null {
		if (!path) return EC_FIELDS;
		const m = /^metadata\.([^.]+)$/.exec(path);
		return m && METADATA_SCHEMA[m[1]] ? METADATA_SCHEMA[m[1]] : null;
	}
	function ecFieldAt(path: string): FieldSchema | undefined {
		const m = /^metadata\.([^.]+)\.(.+)$/.exec(path);
		if (m) return METADATA_SCHEMA[m[1]]?.[m[2]];
		return undefined;
	}
	function ecKeyHints(path: string): string[] {
		if (path === 'metadata') return [...METADATA_TYPES];
		const s = ecSchemaAt(path);
		return s ? Object.keys(s) : [];
	}
	function ecDefaultValueType(path: string, key: string): 'string' | 'number' | 'boolean' | 'array' | 'object' {
		if (path === 'metadata') return 'object';
		const f = ecSchemaAt(path)?.[key];
		return f ? f.t : 'string';
	}
	function ecArrayItemType(path: string): 'object' | 'string' {
		const f = ecFieldAt(path) ?? EC_FIELDS[path];
		if (f?.t === 'array') return f.items?.t === 'string' ? 'string' : 'object';
		return 'object';
	}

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

	onMount(() => {
		loadPublished();
	});
</script>

<div class="page">
	<div class="page-header">
		<h1>Entity Configuration</h1>
		<p class="muted page-desc">Configure the settings used to build this entity's published configuration, and inspect the last published document.</p>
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
		suggestions={EC_KEYS}
		onSaved={loadPublished}
		keyHints={ecKeyHints}
		defaultValueType={ecDefaultValueType}
		arrayItemType={ecArrayItemType}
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
