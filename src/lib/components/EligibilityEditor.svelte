<script lang="ts">
	// Editor for EligibilityConfig (trust mark issuance specs). Gated by the
	// `eligibility_check` feature; when absent the field is not offered at all.
	import type { EligibilityConfig } from '$lib/api/types';

	let {
		value,
		onchange
	}: { value: EligibilityConfig | null | undefined; onchange: (v: EligibilityConfig | null) => void } =
		$props();

	const CHECKER_TYPES = ['none', 'db_list', 'trust_mark', 'trust_path', 'authority_hints', 'entity_id', 'http_list', 'http_list_jwt', 'multiple_and', 'multiple_or'] as const;
	const MODES = ['db_only', 'check_only', 'db_or_check', 'db_and_check', 'custom'] as const;

	let configText = $state(initialText(value, 'config'));
	let parseError = $state<string | null>(null);
	let modeSel = $state<EligibilityConfig['mode']>(initialMode(value));
	let checkerSel = $state(initialChecker(value));
	let ttlInput = $state(String(initialTtl(value)));
	const CONFIG_PLACEHOLDER = '{"trust_anchors":[{"entity_id":"https://ta.example.org"}]}';

	function initialText(v: EligibilityConfig | null | undefined, _tag: string): string {
		return JSON.stringify(v?.checker?.config ?? {}, null, 2);
	}
	function initialMode(v: EligibilityConfig | null | undefined): EligibilityConfig['mode'] {
		return v?.mode ?? 'db_only';
	}
	function initialChecker(v: EligibilityConfig | null | undefined): string {
		return v?.checker?.type ?? 'none';
	}
	function initialTtl(v: EligibilityConfig | null | undefined): number {
		return v?.check_cache_ttl ?? 10;
	}

	function emit(): void {
		const parsed = parseConfig();
		if (parseError) return;
		const next: EligibilityConfig = {
			mode: modeSel,
			checker: { type: checkerSel, ...(parsed ? { config: parsed } : {}) },
			check_cache_ttl: ttlInput !== '' ? Number(ttlInput) : 10
		};
		onchange(next);
	}

	function parseConfig(): Record<string, unknown> | null {
		const t = configText.trim();
		if (!t) return null;
		try {
			const v = JSON.parse(t);
			if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('config must be a JSON object');
			parseError = null;
			return v as Record<string, unknown>;
		} catch (e) {
			parseError = e instanceof Error ? e.message : String(e);
			return null;
		}
	}

	function onMode(e: Event): void {
		modeSel = (e.currentTarget as HTMLSelectElement).value as EligibilityConfig['mode'];
		emit();
	}
	function onChecker(e: Event): void {
		checkerSel = (e.currentTarget as HTMLSelectElement).value;
		emit();
	}
	function onTtl(e: Event): void {
		ttlInput = (e.currentTarget as HTMLInputElement).value;
		emit();
	}
</script>

<div class="wrap">
	<div class="grid">
		<label class="field">
			Mode
			<select class="select" value={modeSel} onchange={onMode}>
				{#each MODES as m (m)}
					<option value={m}>{m}</option>
				{/each}
			</select>
			<span class="helper">How eligibility is determined (db_only / checker / combinations).</span>
		</label>
		<label class="field">
			Checker type
			<select class="select" value={checkerSel} onchange={onChecker}>
				{#each CHECKER_TYPES as t (t)}
					<option value={t}>{t}</option>
				{/each}
			</select>
			<span class="helper">Built-in entity checker (trust_path, entity_id, http_list, …).</span>
		</label>
		<label class="field">
			Cache TTL (s)
			<input class="input" type="number" min="0" value={ttlInput} onchange={onTtl} />
			<span class="helper">0 disables caching of check results.</span>
		</label>
	</div>
	<label class="field">
		Checker config (JSON)
		<textarea class="textarea" rows="5" bind:value={configText} onchange={emit} placeholder={CONFIG_PLACEHOLDER}></textarea>
		{#if parseError}<span class="err">{parseError}</span>{/if}
	</label>
</div>

<style>
	.wrap {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: var(--sp-3);
	}
	.err {
		color: var(--error);
		font-size: 12px;
	}
</style>
