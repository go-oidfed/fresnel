<script lang="ts">
	// Editor for EligibilityConfig (trust mark issuance specs). Gated by the
	// `eligibility_check` feature. Modes are explained in the dropdown; when
	// `db_only` is chosen the checker fields are hidden (the DB is the only
	// source) and the entity checker reuses the enroll endpoint's editor.
	import EntityCheckerEditor from './EntityCheckerEditor.svelte';
	import type { EligibilityConfig } from '#lib/api/types.ts';

	let {
		value,
		onchange,
		anchors = []
	}: {
		value: EligibilityConfig | null | undefined;
		onchange: (v: EligibilityConfig | null) => void;
		anchors?: string[];
	} = $props();

	const MODES = [
		{ v: 'db_only', label: 'DB only (default)', help: 'Checks only the trust mark subject database.' },
		{ v: 'check_only', label: 'Checker only', help: 'Runs only the entity checker; the database is ignored.' },
		{ v: 'db_or_check', label: 'DB or checker', help: 'Checks the database first, falls back to the entity checker.' },
		{ v: 'db_and_check', label: 'DB and checker', help: 'Requires both DB active status AND the checker to pass.' },
		{ v: 'custom', label: 'Custom composition', help: 'Uses a fully custom checker configuration.' }
	] as const;

	let modeSel = $state<EligibilityConfig['mode']>(value?.mode ?? 'db_only');
	let checkerDef = $state<{ type: string; config?: Record<string, unknown> }>({
		type: value?.checker?.type ?? 'none',
		...(value?.checker?.config !== undefined && value?.checker?.config !== null
			? { config: value.checker.config as Record<string, unknown> }
			: {})
	});
	let ttlInput = $state(String(value?.check_cache_ttl ?? 10));

	function emit(): void {
		const next: EligibilityConfig = {
			mode: modeSel,
			checker: { type: checkerDef.type, ...(checkerDef.config !== undefined ? { config: checkerDef.config } : {}) },
			check_cache_ttl: ttlInput !== '' ? Number(ttlInput) : 10
		};
		onchange(next);
	}

	function onMode(e: Event): void {
		modeSel = (e.currentTarget as HTMLSelectElement).value as EligibilityConfig['mode'];
		emit();
	}
	function onChecker(v: { type: string; config?: unknown }): void {
		checkerDef.type = v.type;
		checkerDef.config = (v.config as Record<string, unknown> | undefined);
		emit();
	}
	function onTtl(e: Event): void {
		ttlInput = (e.currentTarget as HTMLInputElement).value;
		emit();
	}

	const currentMode = $derived(MODES.find((m) => m.v === modeSel));
	const showChecker = $derived(modeSel !== 'db_only');
</script>

<div class="wrap">
	<label class="field">
		Mode
		<select class="select" value={modeSel} onchange={onMode}>
			{#each MODES as m (m.v)}
				<option value={m.v}>{m.label}</option>
			{/each}
		</select>
		{#if currentMode}<span class="helper">{currentMode.help}</span>{/if}
	</label>

	{#if showChecker}
		<div class="field">
			<span class="lbl">Entity checker</span>
			<EntityCheckerEditor value={checkerDef} onchange={onChecker} anchors={anchors} />
		</div>
		<label class="field">
			<span class="lbl" title="How long entity-checker results are cached (seconds); 0 disables caching of check results.">Check cache TTL (s) ⓘ</span>
			<input class="input" type="number" min="0" value={ttlInput} onchange={onTtl} />
			<span class="helper">0 disables caching of check results.</span>
		</label>
	{/if}
</div>

<style>
	.wrap {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.lbl {
		font-size: 12.5px;
		font-weight: 600;
	}
	.helper {
		display: block;
		font-size: 11.5px;
		color: var(--muted);
		margin-top: 4px;
	}
</style>
