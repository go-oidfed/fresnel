<script lang="ts">
	// Generic create/edit form driven by per-entity FieldConfig lists.
	// Payload rules (PATCH-friendly):
	//  - empty text/textarea fields are omitted unless `required`
	//  - NaN numbers are omitted
	//  - arrays are always sent (empty array = clear)
	//  - json fields must parse; empty json is omitted
	//  - `nullable` fields gain a "clear" checkbox that sends null
	import EligibilityEditor from './EligibilityEditor.svelte';
	import { ApiError } from '$lib/api/errors';
	import type { EligibilityConfig } from '$lib/api/types';

	export type FieldType = 'text' | 'number' | 'boolean' | 'select' | 'textarea' | 'array' | 'json' | 'eligibility' | 'datetime';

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
		itemType?: 'text' | 'number';
		jsonHint?: string;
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
			} else {
				d[f.name] = v === undefined ? '' : v;
			}
			if (f.nullable) d[f.name + '__clear'] = false;
		}
		return d;
	}

	function toArrayText(v: unknown, itemType?: 'text' | 'number'): string {
		if (!Array.isArray(v)) return '';
		return v.map((x) => String(x)).join(', ');
	}

	function arrayToValue(text: string, itemType?: 'text' | 'number'): (string | number)[] {
		const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
		return itemType === 'number' ? parts.map((p) => Number(p)) : parts;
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
			<label class="field" class:full={f.type === 'json' || f.type === 'eligibility' || f.type === 'textarea' || f.type === 'array'}>
				<span class="lbl">
					{f.label}{#if f.required}<span class="req">*</span>{/if}
					{#if f.helper}<span class="helper">{f.helper}</span>{/if}
				</span>

				{#if f.type === 'json'}
					<textarea
						class="textarea"
						rows={f.rows ?? 7}
						placeholder={f.jsonHint}
						bind:value={draft[f.name + '__json'] as string}
					></textarea>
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
				{:else}
					<input class="input" type={f.secret ? 'password' : 'text'} placeholder={f.placeholder} bind:value={draft[f.name] as string} />
				{/if}

				{#if f.nullable}
					<span class="clear">
						<input class="checkbox" type="checkbox" id={`clr-${f.name}`} bind:checked={draft[f.name + '__clear'] as boolean} />
						<label for={`clr-${f.name}`}>Clear (send null)</label>
					</span>
				{/if}

				{#if errors[f.name]}<span class="err">{errors[f.name]}</span>{/if}
			</label>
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
	.lbl {
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	.req {
		color: var(--error);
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
