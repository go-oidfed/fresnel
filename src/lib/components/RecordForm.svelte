<script lang="ts">
	// Generic create/edit form driven by per-entity FieldConfig lists.
	// Payload rules (PATCH-friendly):
	//  - empty text/textarea fields are omitted unless `required`
	//  - NaN numbers are omitted
	//  - arrays are always sent (empty array = clear)
	//  - json fields must parse; empty json is omitted
	//  - `nullable` fields gain a "clear" checkbox that sends null
	import EligibilityEditor from './EligibilityEditor.svelte';
	import JsonFormEditor from './JsonFormEditor.svelte';
	import { ApiError } from '#lib/api/errors.ts';
	import { privilegeReadOnly, privilegeLabel } from '#lib/privileges.ts';
	import type { EligibilityConfig } from '#lib/api/types.ts';

	export type FieldType = 'text' | 'number' | 'duration' | 'boolean' | 'select' | 'textarea' | 'array' | 'json' | 'eligibility' | 'datetime' | 'privileges';

	export interface FieldConfig {
		name: string;
		label: string;
		type?: FieldType;
		options?: string[];
		placeholder?: string;
		helper?: string;
		rows?: number;
		required?: boolean;
		nullable?: boolean;
		secret?: boolean;
		/** Default value applied to new (create) records only; never overwrites an existing value. */
		default?: unknown;
		/** For `json` fields: render a plain pasted-JSON textarea instead of the guided editor. */
		raw?: boolean;
		/** Only render this field while another (boolean) field has the given value. */
		when?: { field: string; equals?: unknown };
		itemType?: 'text' | 'number';
		jsonHint?: string;
		/** Shape hint for the guided JSON editor (closed object + known/required keys, optional per-key type for auto defaults). */
		jsonSchema?: { closed?: boolean; fields?: { key: string; required?: boolean; type?: import('../json-type').JsonType; helper?: string; enum?: string[] }[] };
	}

	export interface FormConfig {
		fields: FieldConfig[];
	}

	let {
		config,
		value = {},
		title,
		submitLabel = 'Save',
		onSubmit,
		onCancel,
		submitting = false
	}: {
		config: FormConfig;
		value?: object | null;
		title?: string;
		submitLabel?: string;
		onSubmit: (payload: Record<string, unknown>) => void | Promise<void>;
		onCancel?: () => void;
		submitting?: boolean;
	} = $props();

	type Draft = Record<string, unknown>;
	let draft = $state<Draft>(init());
	let errors = $state<Record<string, string>>({});

	function init(): Draft {
		const d: Draft = {};
		// Defaults only apply when creating a fresh record (no existing value),
		// never when editing — an implementation's server-side defaults would
		// otherwise overwrite what the user already has.
		const isCreate = Object.keys(value ?? {}).length === 0;
		for (const f of config.fields) {
			const v = (value as Record<string, unknown> | null)?.[f.name];
			if (f.type === 'json') {
				d[f.name + '__json'] = v === undefined || v === null ? '' : JSON.stringify(v, null, 2);
			} else if (f.type === 'array') {
				d[f.name + '__array'] = toArrayText(v, f.itemType);
			} else if (f.type === 'eligibility') {
				d[f.name] = v === undefined ? null : v;
			} else if (f.type === 'datetime') {
				d[f.name] = toLocalInput(v);
			} else if (f.type === 'privileges') {
				d[f.name + '__priv'] = parsePrivileges(v);
			} else if (f.type === 'duration') {
				d[f.name] = v === undefined || v === null ? '' : secondsToText(v);
			} else {
				d[f.name] = v === undefined ? (isCreate && f.default !== undefined ? f.default : '') : v;
			}
			if (f.nullable) d[f.name + '__clear'] = false;
		}
		return d;
	}

	/** Serialized privilege list "name[:ro|rw],..." → map name → mode. */
	function parsePrivileges(v: unknown): Record<string, 'ro' | 'rw'> {
		const map: Record<string, 'ro' | 'rw'> = {};
		if (typeof v !== 'string' || !v) return map;
		for (const part of v.split(',')) {
			const s = part.trim();
			if (!s) continue;
			const eq = s.lastIndexOf(':');
			const name = eq === -1 ? s : s.slice(0, eq);
			const mode = eq === -1 ? '' : s.slice(eq + 1);
			if (name && (mode === 'ro' || mode === 'rw')) map[name] = mode;
		}
		return map;
	}

	function toArrayText(v: unknown, itemType?: 'text' | 'number'): string {
		if (!Array.isArray(v)) return '';
		return v.map((x) => String(x)).join(', ');
	}

	function arrayToValue(text: string, itemType?: 'text' | 'number'): (string | number)[] {
		const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
		return itemType === 'number' ? parts.map((p) => Number(p)) : parts;
	}

	/** Seconds → compact human duration ("2h", "30m", "90s"); '' for empty/0. */
	function secondsToText(v: unknown): string {
		const s = Number(v);
		if (!Number.isFinite(s) || s < 0) return '';
		if (s === 0) return '0s';
		const units: [number, string][] = [
			[604800, 'w'],
			[86400, 'd'],
			[3600, 'h'],
			[60, 'm'],
			[1, 's']
		];
		for (const [div, suffix] of units) {
			if (s >= div && s % div === 0) return `${Math.floor(s / div)}${suffix}`;
		}
		return `${s}s`;
	}
	/** "30m", "2h", "1.5d" → seconds; NaN when unparseable/empty. */
	function textToSeconds(t: string): number {
		const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?$/.exec(t.trim());
		if (!m) return NaN;
		const n = parseFloat(m[1]);
		const mult: Record<string, number> = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
		return Math.round(n * (mult[m[2] || 's'] ?? 1));
	}

	const pad = (n: number) => String(n).padStart(2, '0');

	/** RFC 3339 → datetime-local input value (local time, no seconds/offset), or ''. */
	function toLocalInput(iso: unknown): string {
		if (typeof iso !== 'string' || !iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

	/** datetime-local value (interpreted as local time) → RFC 3339, or undefined if empty/invalid. */
	function fromLocalInput(v: unknown): string | undefined {
		if (typeof v !== 'string' || v === '') return undefined;
		const d = new Date(v);
		if (Number.isNaN(d.getTime())) return undefined;
		return d.toISOString();
	}

	function jsonToValue(text: string): unknown {
		return JSON.parse(text);
	}

	/** Best-effort parse of a JSON field's draft text for the guided editor. */
	function parsedJson(name: string): unknown {
		const t = (draft[name + '__json'] as string) ?? '';
		if (t.trim() === '') return null;
		try {
			return JSON.parse(t);
		} catch {
			return null;
		}
	}

	function buildPayload(): Draft {
		const payload: Draft = {};
		for (const f of config.fields) {
			if (f.nullable && draft[f.name + '__clear']) {
				payload[f.name] = null;
				continue;
			}
			switch (f.type) {
				case 'json': {
					const t = (draft[f.name + '__json'] as string) ?? '';
					if (t.trim() === '') continue;
					payload[f.name] = jsonToValue(t);
					break;
				}
				case 'array': {
					payload[f.name] = arrayToValue((draft[f.name + '__array'] as string) ?? '', f.itemType);
					break;
				}
				case 'number': {
					const raw = draft[f.name];
					if (raw === '' || raw === undefined || raw === null) {
						if (f.required) throw new Error(`"${f.label}" is required`);
						continue;
					}
					const n = Number(raw);
					if (Number.isNaN(n)) throw new Error(`"${f.label}" must be a number`);
					payload[f.name] = n;
					break;
				}
				case 'duration': {
					const raw = (draft[f.name] as string) ?? '';
					if (raw.trim() === '') {
						if (f.required) throw new Error(`"${f.label}" is required`);
						continue;
					}
					const secs = textToSeconds(raw);
					if (Number.isNaN(secs)) throw new Error(`"${f.label}" must be a duration like 30m, 2h or 1.5d`);
					payload[f.name] = secs;
					break;
				}
				case 'boolean': {
					payload[f.name] = Boolean(draft[f.name]);
					break;
				}
				case 'datetime': {
					const v = (draft[f.name] as string) ?? '';
					if (v === '') {
						if (f.required) throw new Error(`"${f.label}" is required`);
						continue;
					}
					const iso = fromLocalInput(v);
					if (!iso) throw new Error(`"${f.label}" must be a valid date and time`);
					payload[f.name] = iso;
					break;
				}
				case 'eligibility': {
					if (draft[f.name] !== null && draft[f.name] !== undefined) payload[f.name] = draft[f.name];
					break;
				}
				case 'select': {
					const v = draft[f.name];
					if (v === '' || v === undefined || v === null) {
						if (f.required) throw new Error(`"${f.label}" is required`);
						continue;
					}
					payload[f.name] = v as string;
					break;
				}
				case 'privileges': {
					const map = draft[f.name + '__priv'] as Record<string, 'ro' | 'rw'>;
					const entries = Object.entries(map);
					if (entries.length === 0) continue; // empty → omit (full admin / leave unchanged)
					payload[f.name] = entries.map(([k, m]) => `${k}:${m}`).join(',');
					break;
				}
				default: {
					const v = (draft[f.name] as string) ?? '';
					if (v.trim() === '') {
						if (f.required) throw new Error(`"${f.label}" is required`);
						continue;
					}
					payload[f.name] = v;
				}
			}
		}
		return payload;
	}

	async function submit(): Promise<void> {
		errors = {};
		let payload: Draft;
		try {
			payload = buildPayload();
		} catch (e) {
			errors = { form: e instanceof Error ? e.message : String(e) };
			return;
		}
		try {
			await onSubmit(payload);
		} catch (e) {
			errors = { form: e instanceof ApiError ? `${e.code} — ${e.description ?? ''}`.trim() : e instanceof Error ? e.message : String(e) };
		}
	}
</script>

<form class="form" onsubmit={(e) => { e.preventDefault(); submit(); }}>
	{#if title}<h2>{title}</h2>{/if}
	<div class="grid">
		{#each config.fields as f (f.name)}
			{#if !f.when || draft[f.when.field] === (f.when.equals ?? true)}
				<label class="field" class:full={f.type === 'json' || f.type === 'eligibility' || f.type === 'textarea' || f.type === 'array' || f.type === 'privileges'}>
					<span class="lbl" title={f.helper ?? undefined}>
						{f.label}{#if f.required}<span class="req">*</span>{/if}
						{#if f.helper}<span class="tip" aria-hidden="true">ⓘ</span>{/if}
					</span>

					{#if f.type === 'json'}
						{#if f.raw}
							<textarea class="textarea" rows={f.rows ?? 4} placeholder={f.jsonHint ?? 'Paste JSON here'} bind:value={draft[f.name + '__json'] as string}></textarea>
						{:else}
							<JsonFormEditor
								value={parsedJson(f.name)}
								schema={f.jsonSchema}
								onchange={(v) => {
									if (v === null || v === undefined || (typeof v === 'object' && Object.keys(v as object).length === 0 && !Array.isArray(v))) {
										draft[f.name + '__json'] = '';
									} else {
										draft[f.name + '__json'] = JSON.stringify(v, null, 2);
									}
									delete errors[f.name];
								}}
							/>
						{/if}
				{:else if f.type === 'eligibility'}
					<EligibilityEditor
						value={draft[f.name] as EligibilityConfig | null}
						onchange={(v) => (draft[f.name] = v)}
					/>
				{:else if f.type === 'array'}
					<input
						class="input"
						type="text"
						placeholder={f.placeholder ?? 'comma-separated values'}
						bind:value={draft[f.name + '__array'] as string}
					/>
				{:else if f.type === 'privileges'}
					<div class="privgrid">
						{#each f.options ?? [] as p (p)}
							{@const readonly = privilegeReadOnly(p)}
							{@const privMap = draft[f.name + '__priv'] as Record<string, 'ro' | 'rw'>}
							{@const mode = readonly ? 'ro' : (privMap[p] ?? 'rw')}
							<label class="privrow">
								<input
									class="checkbox"
									type="checkbox"
									checked={privMap[p] !== undefined}
									onchange={(e) => {
										if (e.currentTarget.checked) {
											if (privMap[p] === undefined) privMap[p] = readonly ? 'ro' : 'rw';
										} else {
											delete privMap[p];
										}
										draft[f.name + '__priv'] = privMap;
									}}
								/>
								<span class="mono" title={p}>{privilegeLabel(p)}</span>
								<button
									type="button"
									class="privmode"
									class:on={!readonly && privMap[p] !== undefined && mode === 'rw'}
									disabled={privMap[p] === undefined || readonly}
									title={readonly ? 'Read-only group' : mode === 'rw' ? 'Full access (read + write)' : 'Read-only access'}
									onclick={() => {
										privMap[p] = mode === 'rw' ? 'ro' : 'rw';
										draft[f.name + '__priv'] = privMap;
									}}
								>
									{mode}
								</button>
							</label>
						{/each}
					</div>
				{:else if f.type === 'boolean'}
					<span class="boolrow">
						<input class="checkbox" type="checkbox" bind:checked={draft[f.name] as boolean} />
					</span>
				{:else if f.type === 'select'}
					<select class="select" bind:value={draft[f.name] as string}>
						<option value="">— none —</option>
						{#each f.options ?? [] as o (o)}
							<option value={o}>{o}</option>
						{/each}
					</select>
				{:else if f.type === 'textarea'}
					<textarea class="textarea" rows={f.rows ?? 4} placeholder={f.placeholder} bind:value={draft[f.name] as string}></textarea>
				{:else if f.type === 'datetime'}
					<input class="input" type="datetime-local" bind:value={draft[f.name] as string} />
				{:else if f.type === 'number'}
					<input class="input" type="number" placeholder={f.placeholder} bind:value={draft[f.name] as string} />
				{:else if f.type === 'duration'}
					<input class="input" placeholder={f.placeholder ?? 'e.g. 2h, 30m, 1.5d'} bind:value={draft[f.name] as string} />
				{:else}
					<input class="input" type={f.secret ? 'password' : 'text'} placeholder={f.placeholder} bind:value={draft[f.name] as string} />
				{/if}

				{#if f.nullable && ((value as Record<string, unknown> | null)?.[f.name] ?? null) !== null}
					<span class="clear">
						<input class="checkbox" type="checkbox" id={`clr-${f.name}`} bind:checked={draft[f.name + '__clear'] as boolean} />
						<label for={`clr-${f.name}`}>Clear (send null)</label>
					</span>
				{/if}

				{#if errors[f.name]}<span class="err">{errors[f.name]}</span>{/if}
			</label>
			{/if}
		{/each}
	</div>

	{#if errors.form}<div class="ferr">{errors.form}</div>{/if}

	<div class="actions">
		<button class="btn btn-accent" type="submit" disabled={submitting}>
			{#if submitting}<span class="spinner"></span>{/if}
			{submitLabel}
		</button>
		{#if onCancel}
			<button class="btn" type="button" onclick={onCancel} disabled={submitting}>Cancel</button>
		{/if}
	</div>
</form>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: var(--sp-4);
		align-items: start;
	}
	.full {
		grid-column: 1 / -1;
	}
	.lbl {
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.req {
		color: var(--error);
	}

	.tip {
		margin-inline-start: 2px;
		font-size: 11px;
		line-height: 1;
		color: var(--muted);
		border-radius: 50%;
	}
	.boolrow {
		padding-top: 2px;
	}
	.clear {
		display: flex;
		align-items: center;
		gap: 6px;
		font-weight: 400;
		color: var(--muted);
		font-size: 12px;
	}
	.privgrid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 6px 16px;
		max-height: min(40vh, 260px);
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-2);
	}
	.privrow {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12.5px;
	}
	.privmode {
		margin-left: auto;
		min-width: 30px;
		padding: 2px 7px;
		font-family: var(--mono);
		font-size: 11px;
		font-weight: 600;
		text-align: center;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--muted);
		cursor: pointer;
	}
	.privmode.on {
		background: color-mix(in srgb, var(--accent) 18%, transparent);
		border-color: var(--accent);
		color: var(--accent);
	}
	.privmode:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.err,
	.ferr {
		color: var(--error);
		font-size: 12px;
		font-family: var(--mono);
	}
	.actions {
		display: flex;
		gap: var(--sp-2);
	}
</style>
