<script lang="ts">
	// Recursive editor for an entity-checker definition `{ type, config }`.
	// Composite types (multiple_and / multiple_or) hold an array of nested
	// checker definitions; the simple types are rendered as structured forms
	// (with a raw-JSON fallback). Config shapes (lighthouse entity_checker.go
	// and https://go-oidfed.github.io/lighthouse/main/features/entity_checks):
	//   trust_mark:      { trust_mark_type, trust_anchors | trust_mark_issuer_jwks, trust_mark_owner? }
	//   trust_path:      { trust_anchors }
	//   authority_hints: { entity_id }
	//   entity_id:       { entity_ids }
	//   http_list:       { url, method?, headers?, timeout?, cache_ttl? }
	//   http_list_jwt:   { url, method?, headers?, timeout?, cache_ttl?, list_claim?, verification:{mode,jwks?|trust_anchors?} }
	//   http:            { url, method?, headers?, timeout?, body_mode? }
	//   cmd:             { path, args?, env?, timeout? }
	import EntityCheckerEditor from './EntityCheckerEditor.svelte';

	export interface EntityCheckerDef {
		type: string;
		config?: unknown;
	}

	let { value, onchange, depth = 0, anchors = [] }: {
		value: EntityCheckerDef | null;
		onchange: (v: EntityCheckerDef) => void;
		depth?: number;
		/** Entity IDs of the configured trust anchors, shown as a selector. */
		anchors?: string[];
	} = $props();

	const TYPES = ['none', 'trust_mark', 'trust_path', 'authority_hints', 'entity_id', 'http_list', 'http_list_jwt', 'http', 'cmd', 'multiple_and', 'multiple_or'] as const;
	const isComposite = (t: string) => t === 'multiple_and' || t === 'multiple_or';

	const DESC: Record<string, string> = {
		none: 'always allows access',
		trust_mark: 'advertises and verifies a trust mark',
		trust_path: 'requires a valid trust path to a trust anchor',
		authority_hints: 'requires the listed superior in authority_hints',
		entity_id: 'requires the entity to be one of the allowed IDs',
		http_list: 'fetches a list of allowed entity IDs over HTTP',
		http_list_jwt: 'fetches a signed JWT list of allowed entity IDs',
		http: 'queries an HTTP decision service per entity',
		cmd: 'runs an external command to decide',
		multiple_and: 'all of the sub-checks must pass',
		multiple_or: 'any of the sub-checks must pass'
	};
	const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
	const METHOD_DEFAULT: Record<string, string> = { http_list: 'GET', http_list_jwt: 'GET', http: 'POST' };
	const BODY_MODES = ['entity_configuration', 'entity_id', 'none'];
	const CONFIG_HINTS: Record<string, string> = {
		trust_path: '{"trust_anchors":["https://ta.example.org"]}',
		entity_id: '{"entity_ids":["https://entity.example.org"]}',
		authority_hints: '{"entity_id":"https://superior.example.org"}',
		trust_mark: '{"trust_mark_type":"https://example.org/trust-mark","trust_anchors":[…] }',
		http_list: '{"url":"https://…","cache_ttl":300}',
		http_list_jwt: '{"url":"https://…","verification":{"mode":"trust_anchor","trust_anchors":[…]}}',
		http: '{"url":"https://…","body_mode":"entity_configuration"}',
		cmd: '{"path":"/usr/local/bin/check-entity.sh"}'
	};
	const JWKS_HINT = '{"keys":[...]}';

	const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
	const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
	const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

	// Internal state is initialized once from `value`; it is the source of
	// truth while editing (the parent round-trips emitted changes back into
	// `value`, which must not reset in-progress edits).
	let typeSel = $state(initialType());
	let rawMode = $state(false);
	let cfgText = $state('');
	let cfgErr = $state<string | null>(null);
	let children = $state<EntityCheckerDef[]>(initialChildren());
	// Styled form fields for the current simple type (keys mirror the config,
	// except headers which is edited as a row array and serialized to an object).
	let form = $state<Record<string, unknown>>(initialForm());
	// Trust-anchor selection (trust_path / trust_mark / http_list_jwt trust_anchor mode).
	let taSel = $state<string[]>(anchorsFromConfig());
	// trust_mark trust-anchor vs issuer-jwks verification mode (default anchors).
	let tmMode = $state<'anchors' | 'jwks'>(initialTmMode());
	// http_list_jwt verification mode (default trust_anchor).
	let verMode = $state<'jwks' | 'trust_anchor'>(initialVerMode());
	// Per-type snapshots so switching away and back keeps what was entered.
	let snapshots = $state<Record<string, Record<string, unknown>>>({});

	function initialType(): string {
		return value?.type ?? 'none';
	}
	function initialChildren(): EntityCheckerDef[] {
		const c = value?.config;
		return Array.isArray(c) ? (c as EntityCheckerDef[]) : [];
	}
	function initialForm(): Record<string, unknown> {
		const c = value?.config;
		return c && typeof c === 'object' && !Array.isArray(c) ? { ...(c as Record<string, unknown>) } : {};
	}
	function initialTmMode(): 'anchors' | 'jwks' {
		return form['trust_mark_issuer_jwks'] === undefined || form['trust_mark_issuer_jwks'] === null ? 'anchors' : 'jwks';
	}
	function initialVerMode(): 'jwks' | 'trust_anchor' {
		const v = obj(form['verification']);
		const m = v && typeof v['mode'] === 'string' ? v['mode'] : '';
		return m === 'jwks' ? 'jwks' : 'trust_anchor';
	}
	function anchorsFromConfig(): string[] {
		switch (typeSel) {
			case 'trust_path':
			case 'trust_mark':
				return asArray(form['trust_anchors']);
			case 'http_list_jwt': {
				const v = obj(form['verification']);
				return v ? asArray(v['trust_anchors']) : [];
			}
			default:
				return [];
		}
	}
	function asArray(v: unknown): string[] {
		return Array.isArray(v) ? (v as string[]) : [];
	}
	const jsonText = (key: string): string => {
		const v = form[key];
		return v === undefined || v === null ? '' : JSON.stringify(v, null, 2);
	};
	const owner = (): Record<string, unknown> => obj(form['trust_mark_owner']) ?? {};

	// Header rows are edited as [key, value][] and serialized to an object.
	const kvRows = (key: string): [string, string][] => {
		const v = form[key];
		if (Array.isArray(v)) return v as [string, string][];
		const h = obj(v);
		if (!h) return [];
		return Object.entries(h).map(([k, val]) => [k, val === null || val === undefined ? '' : String(val)]);
	};
	function kvToObj(rows: [string, string][]): Record<string, string> {
		const o: Record<string, string> = {};
		for (const [k, v] of rows) if (typeof k === 'string' && k.trim()) o[k] = v;
		return o;
	}

	/** Serialize the current simple-type form; null means "no config". */
	function serialize(): Record<string, unknown> | null {
		switch (typeSel) {
			case 'none':
				return null;
			case 'authority_hints': {
				const id = str(form['entity_id']);
				return id ? { entity_id: id } : null;
			}
			case 'entity_id': {
				const ids = asArray(form['entity_ids']).map((s) => s.trim()).filter(Boolean);
				return ids.length ? { entity_ids: ids } : null;
			}
			case 'trust_path': {
				const as = taSel.map((s) => s.trim()).filter(Boolean);
				return as.length ? { trust_anchors: as } : null;
			}
			case 'trust_mark':
				return trustMarkSerialize();
			case 'http_list':
				return httpListSerialize();
			case 'http_list_jwt':
				return httpListJwtSerialize();
			case 'http':
				return httpSerialize();
			case 'cmd':
				return cmdSerialize();
			default:
				return null;
		}
	}
	function trustMarkSerialize(): Record<string, unknown> | null {
		const out: Record<string, unknown> = {};
		const t = str(form['trust_mark_type']);
		if (t) out.trust_mark_type = t;
		if (tmMode === 'anchors') {
			const as = taSel.map((s) => s.trim()).filter(Boolean);
			if (as.length) out.trust_anchors = as;
		} else {
			const jwks = obj(form['trust_mark_issuer_jwks']);
			if (jwks) out.trust_mark_issuer_jwks = jwks;
			const oe = str(owner()['entity_id']);
			const oj = obj(owner()['jwks']);
			if (oe || oj) out.trust_mark_owner = { ...(oe ? { entity_id: oe } : {}), ...(oj ? { jwks: oj } : {}) };
		}
		return Object.keys(out).length ? out : null;
	}
	function httpFields(out: Record<string, unknown>, defaults: { method: string }): void {
		const m = str(form['method']);
		if (m) out.method = m;
		const headers = kvToObj(kvRows('headers'));
		if (Object.keys(headers).length) out.headers = headers;
		if (num(form['timeout']) !== undefined) out.timeout = num(form['timeout']);
	}
	function httpListSerialize(): Record<string, unknown> | null {
		const url = str(form['url']);
		if (!url) return null;
		const out: Record<string, unknown> = { url };
		httpFields(out, { method: 'GET' });
		if (num(form['cache_ttl']) !== undefined) out.cache_ttl = num(form['cache_ttl']);
		return out;
	}
	function httpSerialize(): Record<string, unknown> | null {
		const url = str(form['url']);
		if (!url) return null;
		const out: Record<string, unknown> = { url };
		httpFields(out, { method: 'POST' });
		const bm = str(form['body_mode']);
		if (bm) out.body_mode = bm;
		return out;
	}
	function httpListJwtSerialize(): Record<string, unknown> | null {
		const url = str(form['url']);
		if (!url) return null;
		const out: Record<string, unknown> = { url };
		httpFields(out, { method: 'GET' });
		if (num(form['cache_ttl']) !== undefined) out.cache_ttl = num(form['cache_ttl']);
		const lc = str(form['list_claim']);
		if (lc) out.list_claim = lc;
		const verification: Record<string, unknown> = { mode: verMode };
		if (verMode === 'jwks') {
			const jwks = obj(form['verification_jwks']);
			if (jwks) verification.jwks = jwks;
		} else {
			const as = taSel.map((s) => s.trim()).filter(Boolean);
			if (as.length) verification.trust_anchors = as;
		}
		out.verification = verification;
		return out;
	}
	function cmdSerialize(): Record<string, unknown> | null {
		const path = str(form['path']);
		if (!path) return null;
		const out: Record<string, unknown> = { path };
		const args = asArray(form['args']).map((s) => s.trim()).filter(Boolean);
		if (args.length) out.args = args;
		const env = asArray(form['env']).map((s) => s.trim()).filter(Boolean);
		if (env.length) out.env = env;
		if (num(form['timeout']) !== undefined) out.timeout = num(form['timeout']);
		return out;
	}

	function emit(): void {
		const cfg = serialize();
		onchange({ type: typeSel, ...(cfg ? { config: cfg } : {}) });
	}

	function applyType(t: string): void {
		if (t === typeSel) return;
		snapshots[typeSel] = { ...form };
		let next = snapshots[t] ?? {};
		// Carry trust_anchors across trust_path <-> trust_mark.
		if (!snapshots[t] && Array.isArray(form['trust_anchors']) && (t === 'trust_path' || t === 'trust_mark')) {
			next = { trust_anchors: [...asArray(form['trust_anchors'])] };
		}
		typeSel = t;
		form = next;
		taSel = anchorsFromConfig();
		tmMode = initialTmMode();
		verMode = initialVerMode();
		cfgErr = null;
	}

	function onType(e: Event): void {
		const t = (e.currentTarget as HTMLSelectElement).value;
		applyType(t);
		rawMode = false;
		if (isComposite(t)) {
			onchange({ type: t, config: children });
		} else {
			emit();
		}
	}

	function toggleRaw(): void {
		rawMode = !rawMode;
		if (rawMode) cfgText = JSON.stringify(serialize() ?? {}, null, 2);
	}

	/** Raw-JSON mode: commit only when the text parses. */
	function emitRaw(): void {
		const t = cfgText.trim();
		if (!t) {
			onchange({ type: typeSel });
			cfgErr = null;
			return;
		}
		try {
			const v = JSON.parse(t);
			if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('config must be a JSON object');
			cfgErr = null;
			onchange({ type: typeSel, config: v as Record<string, unknown> });
		} catch (e) {
			cfgErr = e instanceof Error ? e.message : String(e);
		}
	}

	function setStr(key: string, v: string): void {
		form = { ...form, [key]: v };
		emit();
	}
	function setNum(key: string, raw: string): void {
		if (!raw.trim()) {
			const next = { ...form };
			delete next[key];
			form = next;
			emit();
			return;
		}
		const n = Number(raw);
		if (Number.isNaN(n)) {
			cfgErr = `"${key}" must be a number`;
			return;
		}
		cfgErr = null;
		form = { ...form, [key]: n };
		emit();
	}
	function addItem(key: string): void {
		form = { ...form, [key]: [...asArray(form[key]), ''] };
	}
	function setItem(key: string, i: number, v: string): void {
		const l = [...asArray(form[key])];
		l[i] = v;
		form = { ...form, [key]: l };
		emit();
	}
	function removeItem(key: string, i: number): void {
		form = { ...form, [key]: asArray(form[key]).filter((_, j) => j !== i) };
		emit();
	}
	function toggleTa(id: string): void {
		const next = taSel.includes(id) ? taSel.filter((x) => x !== id) : [...taSel, id];
		taSel = next;
		if (typeSel === 'http_list_jwt') {
			form = { ...form, verification: { ...(obj(form['verification']) ?? {}), trust_anchors: next } };
		} else {
			form = { ...form, trust_anchors: next };
		}
		emit();
	}
	function setJson(key: string, text: string): void {
		if (!text.trim()) {
			const next = { ...form };
			delete next[key];
			form = next;
			cfgErr = null;
			emit();
			return;
		}
		try {
			const v = JSON.parse(text);
			if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('must be a JSON object');
			form = { ...form, [key]: v };
			cfgErr = null;
			emit();
		} catch (e) {
			cfgErr = e instanceof Error ? e.message : String(e);
		}
	}
	function setOwnerEntity(v: string): void {
		form = { ...form, trust_mark_owner: { ...owner(), entity_id: v } };
		emit();
	}
	function setOwnerJwks(text: string): void {
		if (!text.trim()) {
			const o = { ...owner() };
			delete o['jwks'];
			form = { ...form, trust_mark_owner: o };
			cfgErr = null;
			emit();
			return;
		}
		try {
			const v = JSON.parse(text);
			if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('must be a JSON object');
			form = { ...form, trust_mark_owner: { ...owner(), jwks: v } };
			cfgErr = null;
			emit();
		} catch (e) {
			cfgErr = e instanceof Error ? e.message : String(e);
		}
	}
	function kvAdd(key: string): void {
		form = { ...form, [key]: [...kvRows(key), ['', '']] };
	}
	function kvSet(key: string, i: number, part: 0 | 1, v: string): void {
		const rows = [...kvRows(key)];
		rows[i] = [part === 0 ? v : rows[i][0], part === 1 ? v : rows[i][1]];
		form = { ...form, [key]: rows };
		emit();
	}
	function kvRemove(key: string, i: number): void {
		form = { ...form, [key]: kvRows(key).filter((_, j) => j !== i) };
		emit();
	}
</script>

{#snippet taSelector(label: string, optional = false)}
	<div class="f">
		<span class="lbl">{label}{#if optional}<span class="opt"> (optional)</span>{/if}</span>
		{#if anchors.length === 0}
			<p class="muted">No trust anchors configured yet.</p>
		{:else}
			<div class="ta-list">
				{#each anchors as id (id)}
					<label class="ta-row">
						<input class="checkbox" type="checkbox" checked={taSel.includes(id)} onchange={() => toggleTa(id)} />
						<span class="mono">{id}</span>
					</label>
				{/each}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet textField(key: string, label: string, ph?: string)}
	<label class="f">
		<span class="lbl">{label}</span>
		<input class="input" placeholder={ph} value={str(form[key])} onchange={(e) => setStr(key, (e.currentTarget as HTMLInputElement).value)} />
	</label>
{/snippet}

{#snippet listField(key: string, label: string, ph: string, addLabel: string)}
	<div class="f">
		<span class="lbl">{label}</span>
		{#each asArray(form[key]) as id, i (i)}
			<div class="row-cell">
				<input class="input" placeholder={ph} value={id} onchange={(e) => setItem(key, i, (e.currentTarget as HTMLInputElement).value)} />
				<button class="btn btn-ghost btn-sm" type="button" title="Remove" onclick={() => removeItem(key, i)}>×</button>
			</div>
		{/each}
		<button class="btn btn-ghost btn-sm" type="button" onclick={() => addItem(key)}>{addLabel}</button>
	</div>
{/snippet}

{#snippet kvField(key: string, kPlaceholder = 'Header', vPlaceholder = 'Value')}
	<div class="f">
		<span class="lbl">Headers <span class="opt">(optional, key-value)</span></span>
		{#each kvRows(key) as row, i (i)}
			<div class="row-cell kv">
				<input class="input" value={row[0]} placeholder={kPlaceholder} onchange={(e) => kvSet(key, i, 0, (e.currentTarget as HTMLInputElement).value)} />
				<input class="input" value={row[1]} placeholder={vPlaceholder} onchange={(e) => kvSet(key, i, 1, (e.currentTarget as HTMLInputElement).value)} />
				<button class="btn btn-ghost btn-sm" type="button" title="Remove" onclick={() => kvRemove(key, i)}>×</button>
			</div>
		{/each}
		<button class="btn btn-ghost btn-sm" type="button" onclick={() => kvAdd(key)}>+ add header</button>
	</div>
{/snippet}

{#snippet numField(key: string, label: string, ph?: string)}
	<label class="f">
		<span class="lbl">{label} <span class="opt">(seconds)</span></span>
		<input class="input" type="number" min="0" placeholder={ph} value={num(form[key]) === undefined ? '' : num(form[key])} onchange={(e) => setNum(key, (e.currentTarget as HTMLInputElement).value)} />
	</label>
{/snippet}

{#snippet methodField()}
	<label class="f">
		<span class="lbl">Method <span class="opt">(optional)</span></span>
		<select class="select" value={METHODS.includes(str(form['method'])) ? str(form['method']) : METHOD_DEFAULT[typeSel]} onchange={(e) => setStr('method', (e.currentTarget as HTMLSelectElement).value)}>
			{#each METHODS as m (m)}
				<option value={m}>{m === METHOD_DEFAULT[typeSel] ? `${m} (default)` : m}</option>
			{/each}
		</select>
	</label>
{/snippet}

<div class="checker">
	<div class="row">
		<select class="select type" value={typeSel} onchange={onType}>
			{#each TYPES as t (t)}
				<option value={t}>{t}</option>
			{/each}
		</select>
		<span class="muted sub">{DESC[typeSel] ?? ''}</span>
		{#if !isComposite(typeSel) && typeSel !== 'none'}
			<button class="link rawtoggle" type="button" onclick={toggleRaw}>{rawMode ? 'form view' : 'raw JSON'}</button>
		{/if}
	</div>

	{#if isComposite(typeSel)}
		<div class="children">
			{#each children as child, i (i)}
				<div class="child">
					<span class="idx" title={`Sub-checker ${i + 1}`}>{i + 1}</span>
					<EntityCheckerEditor value={child} onchange={(nv) => { const c = [...children]; c[i] = nv; children = c; onchange({ type: typeSel, config: c }); }} depth={depth + 1} anchors={anchors} />
					<button class="btn btn-ghost btn-sm" type="button" title="Remove sub-checker" onclick={() => { const c = children.filter((_, j) => j !== i); children = c; onchange({ type: typeSel, config: c }); }}>×</button>
				</div>
			{/each}
			<button class="btn btn-sm btn-ghost" type="button" onclick={() => { const c = [...children, { type: 'trust_path', config: {} }]; children = c; onchange({ type: typeSel, config: c }); }}>+ add sub-checker</button>
		</div>
	{:else}
		{#if rawMode}
			<textarea
				class="textarea cfg"
				rows={depth === 0 ? 5 : 3}
				placeholder={CONFIG_HINTS[typeSel] ?? 'Check configuration (JSON)'}
				value={cfgText}
				onchange={(e) => { cfgText = (e.currentTarget as HTMLTextAreaElement).value; emitRaw(); }}
			></textarea>
			{#if cfgErr}<div class="err">{cfgErr}</div>{/if}
		{:else if typeSel === 'none'}
			<p class="muted">No configuration needed — matches any entity.</p>
		{:else if typeSel === 'authority_hints'}
			{@render textField('entity_id', 'Superior entity ID', 'https://superior.example.org')}
		{:else if typeSel === 'entity_id'}
			{@render listField('entity_ids', 'Allowed entity IDs', 'https://entity.example.org', '+ add entity ID')}
		{:else if typeSel === 'trust_path'}
			{@render taSelector('Trust anchors')}
		{:else if typeSel === 'trust_mark'}
			{@render textField('trust_mark_type', 'Trust mark type', 'https://example.org/trust-mark-type')}
			<div class="f">
				<span class="lbl">Verify with</span>
				<div class="seg">
					<button type="button" class:active={tmMode === 'anchors'} onclick={() => { tmMode = 'anchors'; emit(); }}>Trust anchors</button>
					<button type="button" class:active={tmMode === 'jwks'} onclick={() => { tmMode = 'jwks'; emit(); }}>Issuer JWKS</button>
				</div>
			</div>
			{#if tmMode === 'anchors'}
				{@render taSelector('Trust anchors')}
			{:else}
				<label class="f">
					<span class="lbl">Trust mark issuer JWKS</span>
					<textarea class="textarea json" rows={3} placeholder={JWKS_HINT} value={jsonText('trust_mark_issuer_jwks')} onchange={(e) => setJson('trust_mark_issuer_jwks', (e.currentTarget as HTMLTextAreaElement).value)}></textarea>
				</label>
				<div class="f">
					<span class="lbl">Trust mark owner <span class="opt">(optional, for delegation)</span></span>
					<input class="input" placeholder="https://owner.example.org" value={str(owner()['entity_id'])} onchange={(e) => setOwnerEntity((e.currentTarget as HTMLInputElement).value)} />
					<textarea class="textarea json" rows={2} placeholder={'owner JWKS, e.g. ' + JWKS_HINT} value={owner()['jwks'] === undefined || owner()['jwks'] === null ? '' : JSON.stringify(owner()['jwks'], null, 2)} onchange={(e) => setOwnerJwks((e.currentTarget as HTMLTextAreaElement).value)}></textarea>
				</div>
			{/if}
		{:else if typeSel === 'http_list'}
			{@render textField('url', 'URL', 'https://registry.example.org/allowed-entities')}
			{@render methodField()}
			{@render kvField('headers')}
			{@render numField('timeout', 'Timeout', '30')}
			{@render numField('cache_ttl', 'Cache TTL', '60')}
		{:else if typeSel === 'http_list_jwt'}
			{@render textField('url', 'URL', 'https://registry.example.org/entities.jwt')}
			{@render methodField()}
			{@render kvField('headers')}
			{@render numField('timeout', 'Timeout', '30')}
			{@render numField('cache_ttl', 'Cache TTL', '60')}
			{@render textField('list_claim', 'List claim', 'entities')}
			<div class="f">
				<span class="lbl">Verification mode</span>
				<div class="seg">
					<button type="button" class:active={verMode === 'jwks'} onclick={() => { verMode = 'jwks'; emit(); }}>JWKS</button>
					<button type="button" class:active={verMode === 'trust_anchor'} onclick={() => { verMode = 'trust_anchor'; emit(); }}>Trust anchor</button>
				</div>
			</div>
			{#if verMode === 'jwks'}
				<label class="f">
					<span class="lbl">Verification JWKS</span>
					<textarea class="textarea json" rows={3} placeholder={JWKS_HINT} value={jsonText('verification_jwks')} onchange={(e) => setJson('verification_jwks', (e.currentTarget as HTMLTextAreaElement).value)}></textarea>
				</label>
			{:else}
				{@render taSelector('Verified trust anchors')}
			{/if}
		{:else if typeSel === 'cmd'}
			{@render textField('path', 'Command path', '/usr/local/bin/check-entity.sh')}
			{@render listField('args', 'Arguments', '--flag', '+ add argument')}
			{@render listField('env', 'Environment (KEY=VALUE)', 'DB_HOST=localhost', '+ add env var')}
			{@render numField('timeout', 'Timeout', '30')}
		{:else if typeSel === 'http'}
			{@render textField('url', 'URL', 'https://decision.example.org/check')}
			{@render methodField()}
			{@render kvField('headers')}
			{@render numField('timeout', 'Timeout', '30')}
			<label class="f">
				<span class="lbl">Body mode <span class="opt">(optional)</span></span>
				<select class="select" value={BODY_MODES.includes(str(form['body_mode'])) ? str(form['body_mode']) : 'entity_configuration'} onchange={(e) => setStr('body_mode', (e.currentTarget as HTMLSelectElement).value)}>
					{#each BODY_MODES as bm (bm)}
						<option value={bm}>{bm === 'entity_configuration' ? `${bm} (default)` : bm}</option>
					{/each}
				</select>
			</label>
		{/if}
		{#if cfgErr}<div class="err">{cfgErr}</div>{/if}
	{/if}
</div>

<style>
	.checker {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.type {
		width: 220px;
	}
	.sub {
		font-size: 12px;
	}
	.rawtoggle {
		margin-inline-start: auto;
		font-size: 12px;
	}
	.children {
		display: flex;
		flex-direction: column;
		gap: 12px;
		border-left: 2px solid var(--border);
		padding-left: var(--sp-3);
	}
	.child {
		display: flex;
		align-items: start;
		gap: 10px;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-2) var(--sp-3);
		background: var(--surface);
	}
	.child:hover {
		border-color: var(--muted);
	}
	.idx {
		flex: none;
		min-width: 22px;
		height: 22px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--border);
		border-radius: 50%;
		font-size: 11px;
		color: var(--muted);
		margin-top: 4px;
	}
	.child :global(.checker) {
		flex: 1;
		min-width: 0;
	}
	.f {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.lbl {
		font-size: 12px;
		font-weight: 600;
	}
	.opt {
		font-weight: 400;
		color: var(--muted);
	}
	.row-cell {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.row-cell .input {
		flex: 1;
		min-width: 0;
	}
	.row-cell.kv .input {
		flex: 1;
	}
	.ta-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-height: min(24vh, 180px);
		overflow-y: auto;
	}
	.ta-row {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12.5px;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		overflow: hidden;
		width: fit-content;
	}
	.seg button {
		border: none;
		background: transparent;
		color: var(--fg);
		font-size: 12px;
		padding: 6px 12px;
		cursor: pointer;
	}
	.seg button.active {
		background: var(--accent);
		color: var(--bg);
		font-weight: 600;
	}
	.json {
		font-family: var(--mono);
		font-size: 12px;
	}
	.cfg {
		font-family: var(--mono);
		font-size: 12px;
	}
	.err {
		color: var(--error);
		font-size: 11px;
		font-family: var(--mono);
	}
</style>
