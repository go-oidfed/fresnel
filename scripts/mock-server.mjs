// Verification mock for the Federation Admin API (admin-spec/lighthouse-openapi.yaml).
// Supports the full feature surface. /info reports a 3-state FeatureState map
// (see the spec): MOCK_FEATURES restricts the `supported` set (the rest become
// `unsupported`), MOCK_DISABLED_FEATURES marks implemented-but-not-enabled
// features (`disabled`). MOCK_AUTH=1 enables user management and token auth:
// POST /login issues session tokens, /users and /tokens are CRUD; without it
// the API is open and the auth/user features are reported unsupported.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8765);
const P = '/api/admin/v2';
const ALL_FEATURES = [
	'conditional_status', 'audit_log', 'authority_hints', 'entity_configuration',
	'published_trust_marks', 'keys', 'kms', 'kms_rotation', 'federation_endpoints',
	'subordinates', 'subordinate_config', 'subordinate_status', 'subordinate_jwks',
	'subordinate_metadata', 'subordinate_metadata_entity_type', 'subordinate_metadata_policy',
	'subordinate_metadata_policy_entity_type', 'subordinate_constraints', 'subordinate_statement',
	'general_metadata_policy', 'general_metadata_policy_entity_type', 'general_constraints',
	'metadata_policy_crit', 'enroll_check', 'trust_anchors', 'trust_mark_types',
	'trust_mark_issuers', 'trust_mark_owners', 'trust_mark_issuance', 'trust_mark_subjects',
	'trust_mark_instances', 'eligibility_check', 'users', 'stats',
	'auth:basic', 'auth:session_tokens', 'auth:service_tokens', 'auth:actor_overwrite', 'auth:privileges'
];
const DISABLED = new Set((process.env.MOCK_DISABLED_FEATURES || '').split(',').filter(Boolean));
const SUPPORTED = new Set(
	process.env.MOCK_FEATURES
		? ALL_FEATURES.filter((f) => process.env.MOCK_FEATURES.split(',').includes(f))
		: ALL_FEATURES
);
const AUTH = process.env.MOCK_AUTH === '1';
// Auth/user management surfaces exist only when users are stored (MOCK_AUTH=1).
const AUTH_FEATURES = new Set(['users', 'auth:basic', 'auth:session_tokens', 'auth:service_tokens', 'auth:actor_overwrite', 'auth:privileges']);
const FEATURE_STATES = Object.fromEntries(
	ALL_FEATURES.map((f) => {
		if (AUTH_FEATURES.has(f) && !AUTH) return [f, 'unsupported'];
		return [f, DISABLED.has(f) ? 'disabled' : SUPPORTED.has(f) ? 'supported' : 'unsupported'];
	})
);
const PRIVILEGE_GROUPS = ['users', 'keys', 'kms', 'subordinates', 'enroll_check', 'trust_marks', 'trust_anchors', 'federation_endpoints', 'auditlog', 'tokens'];

// ---------- state ----------
let nextId = 1000;
const uid = () => nextId++;
const now = Math.floor(Date.now() / 1000);
const iso = (t) => new Date(t * 1000).toISOString();

// users + tokens (token auth management)
const usersList = AUTH
	? [{ id: 1, username: 'admin', password: 'admin', display_name: 'Admin', disabled: false, privileges: '', created_at: iso(now), updated_at: iso(now) }]
	: [];
const sessionTokensByValue = new Map(); // raw session token value -> token record
const tokens = []; // service tokens (and revoked sessions), id-keyed
let nextTokenId = 100;
let nextUserId = 2;
const issueTokenValue = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const ACTIVE_SESSION_TTL = 8 * 3600;

// Stats: deterministic mock data generated within the requested range.
const STATS_ENDPOINTS = ['fetch', 'list', 'resolve', 'entity-configuration', 'trust-anchor'];
const STATS_CLIENTS = ['203.0.113.7', '198.51.100.23', '192.0.2.88', '2001:db8::1', '203.0.113.99', '198.51.100.5'];
const STATS_COUNTRIES = ['DE', 'US', 'NL', 'FR', 'GB', 'JP'];
const STATS_UAS = ['curl/8.5.0', 'oidc-federation-client/1.2', 'Go-http-client/1.1', 'Mozilla/5.0 (compatible)', 'Python-urllib/3.12'];
const STATS_PARAMS = [
	'trust_anchor=https://example.com',
	'scope=openid',
	'client_id=my-client',
	'response_type=code',
	'redirect_uri=https://rp.example/cb',
	'acr_values=urn:mace:incommon:silver'
];
const STATS_LATENCY = { p50_ms: 28, p75_ms: 92, p90_ms: 170, p95_ms: 214, p99_ms: 486, avg_ms: 41.7, min_ms: 2, max_ms: 1240 };

// Per-endpoint latency: scale roughly with the endpoint's weight so the
// drill-down view isn't identical to the instance-wide numbers.
const latencyFor = (endpoint) => {
	if (!endpoint) return STATS_LATENCY;
	const i = STATS_ENDPOINTS.indexOf(endpoint);
	const f = 0.5 + (i === -1 ? 0.4 : i * 0.18);
	return {
		p50_ms: Math.round(28 * f), p75_ms: Math.round(92 * f), p90_ms: Math.round(170 * f),
		p95_ms: Math.round(214 * f), p99_ms: Math.round(486 * f), avg_ms: +(41.7 * f).toFixed(1),
		min_ms: 2, max_ms: Math.round(1240 * f)
	};
};

function statsRange(q) {
	const nowMs = Date.now();
	let fromMs = nowMs - 24 * 3600e3;
	let toMs = nowMs;
	if (q.from || q.to) {
		const f = q.from ? new Date(q.from).getTime() : NaN;
		const t = q.to ? new Date(q.to).getTime() : NaN;
		if (!Number.isNaN(f)) fromMs = f;
		if (!Number.isNaN(t)) toMs = t;
		if (Number.isNaN(fromMs) && Number.isNaN(toMs)) {
			fromMs = nowMs - 24 * 3600e3;
			toMs = nowMs;
		}
	}
	if (!(toMs > fromMs)) toMs = fromMs + 24 * 3600e3;
	return [fromMs, toMs];
}

const statsHours = (fromMs, toMs) => Math.max((toMs - fromMs) / 3600e3, 1);

// Server-side filter, mirroring the lighthouse /stats filter query params
// (status, client_ip, user_agent, param_key, param_value). Each dimension
// narrows the generated window views deterministically so the UI can
// demonstrate per-request (detailed-window) filtering.
const STATUS_SHARE = { 200: 0.972, 404: 0.0168, 429: 0.0112, 500: 0.006 };
function statsFilterState(q) {
	const uaShare = q.user_agent ? 1 / STATS_UAS.length : 1;
	const ipShare = q.client_ip ? 1 / STATS_CLIENTS.length : 1;
	const paramShare = q.param_key ? (q.param_value ? 0.12 : 0.45) : 1;
	let status = null;
	let statusFactor = 1;
	if (q.status) {
		const s = Number(q.status);
		if (STATUS_SHARE[s] !== undefined) { status = s; statusFactor = STATUS_SHARE[s] / 0.972; }
	}
	const shareOf = (d) => (d === 'status' ? statusFactor : d === 'ua' ? uaShare : d === 'ip' ? ipShare : paramShare);
	const totalFactor = statusFactor * uaShare * ipShare * paramShare;
	return {
		status, ua: q.user_agent || null, ip: q.client_ip || null,
		pkey: q.param_key || null, pvalue: q.param_value || null, totalFactor,
		// scale omitting the shares of the listed dimension(s)
		scale: (...skip) => totalFactor / skip.reduce((a, d) => a * shareOf(d), 1)
	};
}

function statsSummaryBody(fromMs, toMs, q = {}) {
	const hours = statsHours(fromMs, toMs);
	const st = statsFilterState(q);
	const total = Math.max(Math.floor(hours * 137.4 * st.totalFactor), 1);
	const errors = st.status !== null ? (st.status >= 400 ? total : 0) : Math.floor(total * 0.028);
	const spread = (n, weights) => {
		const sum = weights.reduce((a, b) => a + b, 0);
		return Object.fromEntries(weights.map((w, i) => [STATS_ENDPOINTS[i], Math.max(Math.floor((n * w) / sum), 1)]));
	};
	const requests_by_status =
		st.status !== null
			? { [st.status]: total }
			: { '200': total - errors, '404': Math.floor(errors * 0.6), '429': errors - Math.floor(errors * 0.6) };
	return {
		total_requests: total,
		total_errors: errors,
		error_rate: total ? Number((errors / total).toFixed(4)) : 0,
		avg_latency_ms: 41.7,
		p50_latency_ms: 28,
		p95_latency_ms: 214,
		p99_latency_ms: 486,
		unique_clients: st.ip !== null ? 1 : Math.max(Math.ceil((Math.ceil(hours / 3) + 40) * st.totalFactor), 1),
		unique_user_agents: st.ua !== null ? 1 : Math.max(Math.floor(17 * st.totalFactor), 1),
		requests_by_status,
		requests_by_endpoint: spread(total, [44, 26, 15, 10, 5])
	};
}

function topEntries(values, fromMs, toMs, limit, st, listDim) {
	const base = Math.floor(statsHours(fromMs, toMs) * 40);
	let src = values;
	let factor = st.scale();
	if (listDim === 'ua' && st.ua !== null) {
		src = values.includes(st.ua) ? [st.ua] : [];
		factor = st.scale('status', 'ip', 'param'); // the whole remaining volume is this one agent
	} else if (listDim === 'ip' && st.ip !== null) {
		src = values.includes(st.ip) ? [st.ip] : [];
		factor = st.scale('status', 'ua', 'param');
	} else if (listDim === 'params' && st.pkey) {
		src = values.filter((v) => v.startsWith(st.pkey + '=') && (!st.pvalue || v.split('=')[1] === st.pvalue));
		factor = st.scale('status', 'ua', 'ip');
	}
	return src.map((v, i) => ({ value: v, count: Math.max(Math.floor((base - i * 7) * factor), 1) })).slice(0, limit);
}

function statsTimeseries(fromMs, toMs, interval, endpoint, q = {}) {
	const st = statsFilterState(q);
	const stepMs = interval === 'minute' ? 60e3 : interval === 'day' ? 86400e3 : interval === 'week' ? 7 * 86400e3 : 3600e3;
	// Scope the volume to a single endpoint when requested (drill-down view).
	const wf = endpoint ? 0.4 + Math.max(STATS_ENDPOINTS.indexOf(endpoint), 0) * 0.12 : 1;
	const pts = [];
	for (let t = fromMs; t <= toMs; t += stepMs) {
		const k = Math.floor(t / 3600e3);
		const volume = Math.max(Math.floor((60 + ((k * 37) % 480)) * wf * st.totalFactor), 1);
		pts.push({
			timestamp: new Date(t).toISOString(),
			request_count: volume,
			// A small, always-present error rate so the error series is visible
			// across any window (real traffic usually has some failures).
			error_count: st.status !== null ? (st.status >= 400 ? Math.max(Math.floor(volume * 0.02), 1) : 0) : Math.max(Math.floor(volume * 0.02), 1),
			avg_latency_ms: 25 + ((k * 7) % 60)
		});
	}
	return pts;
}

function statsDaily(fromMs, toMs) {
	const rows = [];
	for (let t = fromMs; t <= toMs; t += 86400e3) {
		const iso = new Date(t).toISOString();
		const k = Math.floor(t / 86400e3);
		STATS_ENDPOINTS.forEach((e, i) => {
			const status_code = k % 19 === 0 ? 404 : k % 23 === 0 ? 500 : 200;
			const req = ((k * (i + 3) * 11) % 900) + 50;
			rows.push({
				id: rows.length + 1,
				created_at: iso,
				updated_at: iso,
				date: iso.slice(0, 10),
				endpoint: e,
				status_code,
				request_count: req,
				error_count: status_code === 200 ? 0 : Math.floor(req * 0.12),
				duration_p50_ms: 20 + ((i * 7 + k) % 40),
				duration_p95_ms: 60 + ((i * 9 + k * 2) % 120),
				duration_p99_ms: 120 + ((i * 11 + k * 3) % 240),
				duration_avg_ms: 30 + ((i * 6 + k) % 60),
				duration_min_ms: 2,
				duration_max_ms: 400 + ((i * 31 + k * 5) % 900),
				// Per-row dimension lists power the client-side filters (status,
				// user agent, client IP, individual query parameters).
				top_user_agents: [
					{ value: STATS_UAS[i % STATS_UAS.length], count: Math.floor(req * 0.6) },
					{ value: STATS_UAS[(i + 2) % STATS_UAS.length], count: Math.floor(req * 0.4) }
				],
				top_client_ips: [{ value: STATS_CLIENTS[i % STATS_CLIENTS.length], count: req }],
				top_countries: [{ value: STATS_COUNTRIES[i % STATS_COUNTRIES.length], count: req }],
				top_params: [
					{
						value: STATS_PARAMS[(i + k) % STATS_PARAMS.length],
						count: req
					}
				]
			});
		});
	}
	return rows;
}

const trustAnchors = [
	{ id: uid(), entity_id: 'https://ta.example.org', enable_jwks_update: false, key_poll_interval: 0, jwks: { keys: [{ kty: 'EC', crv: 'P-256', kid: 'ta-1', alg: 'ES256', use: 'sig' }] } }
];
const authorities = [
	{ id: uid(), entity_id: 'https://authority.example.org', description: 'Top-level federation authority' }
];
const endpoints = [
	{ type: 'fetch', path: '/fetch', url: 'http://localhost:8765/fetch', auth_enabled: false },
	{ type: 'list', path: '/list', url: 'http://localhost:8765/list', auth_enabled: false }
];
const subordinates = [
	{
		id: uid(), entity_id: 'https://op1.example.org', status: 'active', description: 'Example OP',
		registered_entity_types: ['openid_provider'], enable_jwks_update: true, jwks_poll_interval: 3600,
		jwks: { keys: [{ kty: 'EC', crv: 'P-256', kid: 'op1-1', alg: 'ES256', use: 'sig', x: 'a', y: 'b' }] },
		metadata: { openid_provider: { organization_name: 'OP One', display_name: 'OP One' } },
		metadata_policy: { openid_provider: { scope: { superset_of: ['openid'] } } },
		constraints: { max_path_length: 1 },
		additional_claims: {},
		crit: []
	},
	{
		id: uid(), entity_id: 'https://rp1.example.org', status: 'pending', description: 'Example RP',
		registered_entity_types: ['relying_party'], enable_jwks_update: false, jwks_poll_interval: 0,
		jwks: { keys: [] }, metadata: {}, metadata_policy: {}, constraints: {},
		additional_claims: {}, crit: []
	}
];
const keys = [
	{ kid: 'sig-1', key: { kty: 'EC', crv: 'P-256', kid: 'sig-1', alg: 'ES256', use: 'sig' }, iat: now - 86400, nbf: now - 86400, exp: now + 86400 * 30, revoked_at: null, reason: null }
];
const kmsState = { kms: 'filesystem', alg: 'ES256', pending_alg: null, alg_change_at: null, rsa_key_len: 2048, rotation: { enabled: true, interval: 2592000, overlap: 604800, key_announcement_lead_time: 86400, key_announcement_lead_time_ec_multiplier: null } };
const ecConfig = { lifetime: 86400, crit: [], trust_marks: [] };
const subConfig = { lifetime: 86400, additional_claims: {}, crit: [], constraints: { max_path_length: 2 }, metadata_policy: {} };
const generalConstraints = { max_path_length: 1, naming_constraints: { permitted: ['.example.org'], excluded: [] }, allowed_entity_types: ['openid_provider', 'relying_party'] };
const generalMetaPolicy = { openid_provider: { scope: { superset_of: ['openid', 'profile'] } } };
const critOps = ['subset_of', 'superset_of', 'one_of'];
const trustMarkTypes = [];
const trustMarkIssuers = [];
const trustMarkOwners = [];
const issuanceSpecs = [];
const subjectsBySpec = {};
const instances = [
	{ jti: 'jti-1', trust_mark_type: 'https://example.org/trust-marks/op', subject: 'https://op1.example.org', issued_at: now - 3600, expires_at: now + 86400, state: 'active' },
	{ jti: 'jti-2', trust_mark_type: 'https://example.org/trust-marks/rp', subject: 'https://rp1.example.org', issued_at: now - 7200, expires_at: now - 3600, state: 'expired' }
];
const publishedEC = {
	iss: 'https://example.org', sub: 'https://example.org', iat: now, exp: now + 86400,
	metadata: { federation_entity: { federation_list_endpoint: 'http://localhost:8765/list' } },
	jwks: { keys: [{ kty: 'EC', crv: 'P-256', kid: 'sig-1', alg: 'ES256' }] }
};

// audit log seed
const auditTypes = ['created', 'replaced', 'updated', 'deleted', 'subordinate_status_replaced', 'trust_mark_granted'];
const resourceTypes = ['subordinate', 'trust_anchor', 'trust_mark_type', 'key', 'user', 'token'];
let auditId = 1000;
const auditEvents = Array.from({ length: 137 }, (_, i) => {
	const ts = now - i * 137;
	return {
		id: auditId++,
		timestamp: ts,
		type: auditTypes[i % auditTypes.length],
		resource_type: resourceTypes[i % resourceTypes.length],
		resource_id: `res-${i}`,
		entity_id: i % 4 === 0 ? null : `https://entity-${i}.example.org`,
		actor: i % 3 === 0 ? null : 'admin',
		auth_method: i % 5 === 0 ? 'none' : i % 7 === 0 ? 'system' : 'basic',
		message: i % 11 === 0 ? `change ${i}` : null,
		outcome: i % 13 === 0 ? 'error' : 'success',
		http_method: i % 10 === 0 ? 'DELETE' : i % 3 === 0 ? 'PUT' : i % 2 === 0 ? 'PATCH' : 'POST',
		http_path: `/api/admin/v2/${resourceTypes[i % resourceTypes.length]}s`,
		request_id: i % 9 === 0 ? null : `req-${i}`,
		data_before: i % 5 === 0 ? { entity_id: `https://entity-${i}.example.org` } : undefined,
		data_after: i % 5 === 1 ? { entity_id: `https://entity-${i}.example.org` } : undefined
	};
});

// ---------- helpers ----------
function json(res, code, body) {
	res.writeHead(code, { 'Content-Type': 'application/json' });
	res.end(JSON.stringify(body));
}
function body(req) {
	return new Promise((resolve) => {
		let d = '';
		req.on('data', (c) => (d += c));
		req.on('end', () => {
			if (!d) return resolve(undefined);
			try { resolve(JSON.parse(d)); } catch { resolve(d); }
		});
	});
}
function basicCreds(h) {
	const m = /^Basic (.+)$/.exec(h || '');
	if (!m) return null;
	try {
		const d = Buffer.from(m[1], 'base64').toString('utf8');
		const i = d.indexOf(':');
		if (i < 0) return null;
		return { user: d.slice(0, i), password: d.slice(i + 1) };
	} catch {
		return null;
	}
}

function findUser(username) {
	return usersList.find((u) => u.username === username);
}

function tokenActive(t) {
	return !!t && !t.revoked_at && (!t.expires_at || new Date(t.expires_at).getTime() > Date.now());
}

/** Strips the internal password from a stored user record. */
function toUser(u) {
	const { password, ...rest } = u;
	return rest;
}

/** Strips the raw value from a stored token record. */
function tokenView(t) {
	const { value, ...rest } = t;
	return rest;
}

function authOk(req) {
	if (!AUTH) return true;
	const h = req.headers['authorization'] || '';
	const c = basicCreds(h);
	if (c) {
		const u = findUser(c.user);
		return !!u && !u.disabled && u.password === c.password;
	}
	const m = /^Bearer (.+)$/.exec(h);
	if (m) {
		const value = m[1];
		if (value === 'secret') return true; // legacy mock token
		const session = sessionTokensByValue.get(value);
		if (session && tokenActive(session)) return true;
		const t = tokens.find((x) => x.kind === 'service' && x.value === value);
		if (t && tokenActive(t)) return true;
	}
	return false;
}
function cors(res) {
	res.setHeader('Access-Control-Allow-Origin', '*');
	res.setHeader('Access-Control-Allow-Headers', '*');
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
	res.setHeader('Access-Control-Expose-Headers', '*');
}
function err(res, code, error, error_description) {
	cors(res);
	json(res, code, { error, error_description });
}
function findById(list, id) {
	return list.find((x) => String(x.id) === String(id));
}
function stripUndef(o) {
	for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
	return o;
}
function statusOf(inst) {
	if (inst.state === 'revoked') return 'revoked';
	if (inst.expires_at && inst.expires_at <= now) return 'expired';
	return 'active';
}
function paginate(list, q) {
	const total = list.length;
	const limit = q.limit ? Number(q.limit) : 50;
	const offset = q.offset ? Number(q.offset) : 0;
	return { items: list.slice(offset, offset + limit), total };
}

// ---------- request dispatch ----------
const server = http.createServer(async (req, res) => {
	if (req.method === 'OPTIONS') {
		cors(res);
		res.writeHead(204);
		return res.end();
	}
	cors(res);
	const u = new URL(req.url, `http://localhost:${PORT}`);
	const path = u.pathname;
	const q = Object.fromEntries(u.searchParams);
	const m = req.method;
	if (!path.startsWith(P)) return err(res, 404, 'not_found', `unknown path ${path}`);
	const rp = path.slice(P.length) || '/';

	// Capability discovery is intentionally public: /info answers without auth
	// even when MOCK_AUTH=1 (the admin API requires auth everywhere else).
	if (rp === '/info' && m === 'GET') {
		const info = { software_version: '0.1.0-mock', api_version: '1.0.0', features: FEATURE_STATES };
		if (AUTH) info.privileges = Object.fromEntries(PRIVILEGE_GROUPS.map((g) => [g, 'rw']));
		return json(res, 200, info);
	}

	// session login / logout (unauthenticated; absent without MOCK_AUTH)
	if (rp === '/login' && m === 'POST') {
		if (!AUTH) return err(res, 404, 'not_found', 'no session-token endpoint on this instance');
		const c = basicCreds(req.headers['authorization'] || '');
		if (!c) return err(res, 401, 'invalid_client', 'basic credentials required');
		const u = findUser(c.user);
		if (!u || u.disabled || u.password !== c.password) return err(res, 401, 'invalid_client', 'invalid credentials');
		const t = Math.floor(Date.now() / 1000);
		const value = issueTokenValue('mock-session');
		const rec = {
			id: nextTokenId++,
			kind: 'session',
			name: u.username,
			actor: u.username,
			allow_actor_override: false,
			owner_username: u.username,
			privileges: u.privileges ?? '',
			created_at: iso(t),
			expires_at: iso(t + ACTIVE_SESSION_TTL),
			revoked_at: null,
			value
		};
		sessionTokensByValue.set(value, rec);
		tokens.push(rec);
		audit('created', 'token', rec.id, { after: { kind: 'session', actor: u.username } });
		return json(res, 200, { access_token: value, token_type: 'Bearer', expires_in: ACTIVE_SESSION_TTL, actor: u.username });
	}
	if (rp === '/logout' && m === 'POST') {
		if (!AUTH) return err(res, 404, 'not_found', 'no session-token endpoint on this instance');
		const mm = /^Bearer (.+)$/.exec(req.headers['authorization'] || '');
		const rec = mm ? sessionTokensByValue.get(mm[1]) : undefined;
		if (!rec) return err(res, 401, 'invalid_client', 'invalid session token');
                rec.revoked_at = iso(Math.floor(Date.now() / 1000));
		sessionTokensByValue.delete(mm[1]);
		audit('deleted', 'token', rec.id, { after: { kind: 'session' } });
		return json(res, 204, '');
	}

	if (!authOk(req)) return err(res, 401, 'invalid_request', 'authentication failed');

	// stats (deterministic mock data; from/to defaults to the last 24 hours).
	// Window views honor the server-side filter query params (status,
	// client_ip, user_agent, param_key, param_value); /stats/daily is
	// rollup-backed and ignores them, like the real backend.
	if (rp.startsWith('/stats')) {
		if (rp === '/stats/summary' && m === 'GET') {
			const [f, t] = statsRange(q);
			return json(res, 200, { from: new Date(f).toISOString(), to: new Date(t).toISOString(), summary: statsSummaryBody(f, t, q) });
		}
		const topHit = rp.match(/^\/stats\/top\/([a-z-]+)$/);
		if (topHit && m === 'GET') {
			const [f, t] = statsRange(q);
			const limit = Math.min(Math.max(Number(q.limit) || 10, 1), 100);
			const key = topHit[1];
			const src =
				key === 'endpoints' ? STATS_ENDPOINTS :
				key === 'clients' ? STATS_CLIENTS :
				key === 'countries' ? STATS_COUNTRIES :
				key === 'params' ? STATS_PARAMS : STATS_UAS;
			const field = key === 'user-agents' ? 'user_agents' : key;
			const listDim = key === 'user-agents' ? 'ua' : key === 'clients' ? 'ip' : key === 'params' ? 'params' : null;
			return json(res, 200, { from: new Date(f).toISOString(), to: new Date(t).toISOString(), limit, [field]: topEntries(src, f, t, limit, statsFilterState(q), listDim) });
		}
		if (rp === '/stats/timeseries' && m === 'GET') {
			const [f, t] = statsRange(q);
			const interval = ['minute', 'day', 'week'].includes(q.interval) ? q.interval : 'hour';
			return json(res, 200, { from: new Date(f).toISOString(), to: new Date(t).toISOString(), interval, timeseries: statsTimeseries(f, t, interval, q.endpoint, q) });
		}
		if (rp === '/stats/latency' && m === 'GET') {
			const [f, t] = statsRange(q);
			return json(res, 200, { from: new Date(f).toISOString(), to: new Date(t).toISOString(), latency: latencyFor(q.endpoint) });
		}
		if (rp === '/stats/daily' && m === 'GET') {
			const [f, t] = statsRange(q);
			return json(res, 200, { from: new Date(f).toISOString(), to: new Date(t).toISOString(), daily: statsDaily(f, t) });
		}
		if (rp === '/stats/retention' && m === 'GET') {
			return json(res, 200, { detailed_days: 90, aggregated_days: 365 });
		}
		if (rp === '/stats/export' && m === 'GET') {
			const [f, t] = statsRange(q);
			const rows = statsDaily(f, t);
			if (q.format === 'json') {
				res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="stats.json"' });
				return res.end(JSON.stringify(rows, null, 2));
			}
			const csv = ['date,endpoint,status_code,request_count,error_count', ...rows.map((r) => [r.date, r.endpoint, r.status_code, r.request_count, r.error_count].join(','))].join('\n');
			res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="stats.csv"' });
			return res.end(csv);
		}
		return err(res, 404, 'not_found', 'unknown stats path');
	}

	// users (user management)
	if (rp === '/users' && m === 'GET') return json(res, 200, usersList.map(toUser));
	if (rp === '/users' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.username || !b.password) return err(res, 400, 'invalid_request', 'username and password are required');
		if (findUser(b.username)) return err(res, 409, 'invalid_request', 'user already exists');
		const t = Math.floor(Date.now() / 1000);
		const created = {
			id: nextUserId++,
			username: b.username,
			password: b.password,
			display_name: b.display_name ?? '',
			disabled: false,
			privileges: '',
			created_at: iso(t),
			updated_at: iso(t)
		};
		usersList.push(created);
		audit('created', 'user', created.id, { after: { username: created.username } });
		return json(res, 201, toUser(created));
	}
	{
		const mm = rp.match(/^\/users\/([^/]+)$/);
		if (mm) {
			const uname = decodeURIComponent(mm[1]);
			const idx = usersList.findIndex((u) => u.username === uname);
			if (idx < 0) return err(res, 404, 'not_found', 'user not found');
			const u = usersList[idx];
			if (m === 'GET') return json(res, 200, toUser(u));
			if (m === 'PUT') {
				const b = stripUndef(await body(req));
				if (b.password !== undefined && b.password !== '') u.password = b.password;
				if (b.display_name !== undefined) u.display_name = b.display_name;
				if (b.disabled !== undefined) u.disabled = Boolean(b.disabled);
				if (b.privileges !== undefined) u.privileges = b.privileges;
				u.updated_at = iso(Math.floor(Date.now() / 1000));
				audit('updated', 'user', u.id, { after: { username: u.username } });
				return json(res, 200, toUser(u));
			}
			if (m === 'DELETE') {
				usersList.splice(idx, 1);
				audit('deleted', 'user', u.id, { after: { username: u.username } });
				return json(res, 204, '');
			}
		}
	}

	// tokens (service token management; session tokens are created by /login)
	if (rp === '/tokens' && m === 'GET') {
		const kind = q.kind === 'session' ? 'session' : 'service';
		return json(res, 200, tokens.filter((t) => t.kind === kind).map(tokenView));
	}
	if (rp === '/tokens' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.name) return err(res, 400, 'invalid_request', 'name is required');
		if (b.expires_at && new Date(b.expires_at).getTime() <= Date.now()) {
			return err(res, 400, 'invalid_request', 'expires_at must be in the future');
		}
		const t = Math.floor(Date.now() / 1000);
		const value = issueTokenValue('mock-service');
		const created = {
			id: nextTokenId++,
			kind: 'service',
			name: b.name,
			actor: b.actor ?? 'admin',
			allow_actor_override: Boolean(b.allow_actor_override),
			owner_username: null,
			privileges: typeof b.privileges === 'string' ? b.privileges : '',
			created_at: iso(t),
			expires_at: b.expires_at ?? null,
			revoked_at: null,
			value
		};
		tokens.push(created);
		audit('created', 'token', created.id, { after: { kind: 'service', name: created.name } });
		return json(res, 201, {
			access_token: value,
			token_type: 'Bearer',
			id: created.id,
			name: created.name,
			actor: created.actor,
			allow_actor_override: created.allow_actor_override,
			privileges: created.privileges,
			created_at: created.created_at,
			expires_at: created.expires_at
		});
	}
	{
		const mm = rp.match(/^\/tokens\/(\d+)$/);
		if (mm) {
			const tok = tokens.find((t) => String(t.id) === mm[1]);
			if (!tok) return err(res, 404, 'not_found', 'token not found');
			if (m === 'GET') return json(res, 200, tokenView(tok));
			if (m === 'DELETE') {
				tok.revoked_at = iso(Math.floor(Date.now() / 1000));
				audit('deleted', 'token', tok.id, { after: { kind: tok.kind, name: tok.name } });
				return json(res, 204, '');
			}
		}
	}

	// entity configuration
	if (rp === '/entity-configuration' && m === 'GET') return json(res, 200, publishedEC);
	if (rp === '/entity-configuration/config' && m === 'GET') return json(res, 200, ecConfig);
	if (rp === '/entity-configuration/config' && m === 'PUT') { Object.assign(ecConfig, stripUndef(await body(req))); return json(res, 200, ecConfig); }
	if (rp === '/entity-configuration/config' && m === 'PATCH') { Object.assign(ecConfig, stripUndef(await body(req))); return json(res, 200, ecConfig); }
	if (rp === '/entity-configuration/config' && m === 'DELETE') { for (const k of Object.keys(ecConfig)) delete ecConfig[k]; return json(res, 204, ''); }
	if (rp === '/entity-configuration/jwks' && m === 'GET') return json(res, 200, publishedEC.jwks);

	// trust marks in EC
	if (rp === '/entity-configuration/config/trust-marks' && m === 'GET') return json(res, 200, ecConfig.trust_marks);
	if (rp === '/entity-configuration/config/trust-marks' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.trust_mark_type && !b.trust_mark) return err(res, 400, 'invalid_request', 'trust_mark_type or trust_mark required');
		if (ecConfig.trust_marks.some((t) => t.trust_mark_type === b.trust_mark_type)) return err(res, 409, 'invalid_request', 'trust mark type already added');
		const created = { id: uid(), trust_mark_type: b.trust_mark_type ?? null, ...b };
		ecConfig.trust_marks.push(created);
		return json(res, 201, created);
	}
	if (rp.startsWith('/entity-configuration/config/trust-marks/')) {
		const id = rp.split('/').pop();
		const idx = ecConfig.trust_marks.findIndex((t) => String(t.id) === id);
		if (idx < 0) return err(res, 404, 'not_found', 'trust mark not found');
		if (m === 'GET') return json(res, 200, ecConfig.trust_marks[idx]);
		if (m === 'PUT') { ecConfig.trust_marks[idx] = { id: Number(id), ...stripUndef(await body(req)) }; return json(res, 200, ecConfig.trust_marks[idx]); }
		if (m === 'PATCH') { Object.assign(ecConfig.trust_marks[idx], stripUndef(await body(req))); return json(res, 200, ecConfig.trust_marks[idx]); }
		if (m === 'DELETE') { ecConfig.trust_marks.splice(idx, 1); return json(res, 204, ''); }
	}

	// audit log (filters + pagination)
	if (rp === '/auditlog' && m === 'GET') {
		const types = u.searchParams.getAll('type').filter(Boolean);
		let list = auditEvents.filter((e) => {
			if (q.since && e.timestamp < Number(q.since)) return false;
			if (q.until && e.timestamp > Number(q.until)) return false;
			if (types.length && !types.includes(e.type)) return false;
			if (q.entity_id && e.entity_id !== q.entity_id) return false;
			if (q.resource_type && e.resource_type !== q.resource_type) return false;
			if (q.resource_id && e.resource_id !== q.resource_id) return false;
			if (q.actor && e.actor !== q.actor) return false;
			if (q.auth_method && e.auth_method !== q.auth_method) return false;
			if (q.outcome && e.outcome !== q.outcome) return false;
			return true;
		});
		const limit = Math.min(Number(q.limit || 50), 10000);
		const offset = Number(q.offset || 0);
		const total = list.length;
		const items = list.slice(offset, offset + limit);
		return json(res, 200, { events: items, pagination: { total, limit, offset } });
	}

	// authorities
	if (rp === '/authorities' && m === 'GET') return json(res, 200, authorities);
	if (rp === '/authorities' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.entity_id) return err(res, 400, 'invalid_request', 'entity_id required');
		const created = { id: uid(), description: '', entity_id: b.entity_id, ...b };
		authorities.push(created);
		audit('created', 'authority', created.id, { after: created });
		return json(res, 201, created);
	}
	if (rp.startsWith('/authorities/')) {
		const item = findById(authorities, rp.split('/').pop());
		if (!item) return err(res, 404, 'not_found', 'authority hint not found');
		if (m === 'GET') return json(res, 200, item);
		if (m === 'PUT') { Object.assign(item, stripUndef(await body(req))); return json(res, 200, item); }
		if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete item[k] : (item[k] = b[k]); return json(res, 200, item); }
		if (m === 'DELETE') { authorities.splice(authorities.indexOf(item), 1); return json(res, 204, ''); }
	}

	// federation endpoints
	if (rp === '/federation-endpoints' && m === 'GET') return json(res, 200, endpoints);
	if (rp === '/federation-endpoints' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.type) return err(res, 400, 'invalid_request', 'type required');
		if (endpoints.some((e) => e.type === b.type)) return err(res, 409, 'invalid_request', 'endpoint already exists');
		const created = { auth_enabled: false, path: null, url: null, ...b };
		endpoints.push(created);
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/federation-endpoints\/([^/]+)$/);
		if (mm) {
			const item = endpoints.find((e) => e.type === decodeURIComponent(mm[1]));
			if (!item) return err(res, 404, 'not_found', 'endpoint not found');
			if (m === 'GET') return json(res, 200, item);
			if (m === 'PUT') { Object.assign(item, stripUndef(await body(req))); return json(res, 200, item); }
			if (m === 'PATCH') { Object.assign(item, stripUndef(await body(req))); return json(res, 200, item); }
			if (m === 'DELETE') { endpoints.splice(endpoints.indexOf(item), 1); return json(res, 204, ''); }
		}
	}

	// keys
	if (rp === '/keys' && m === 'GET') return json(res, 200, keys);
	if (rp === '/keys' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.key) return err(res, 400, 'invalid_request', 'key required');
		const created = { kid: b.key.kid, key: b.key, iat: b.iat ?? now, nbf: b.nbf ?? now, exp: b.exp ?? null, revoked_at: null, reason: null };
		keys.push(created);
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/keys\/([^/]+)$/);
		if (mm) {
			const k = keys.find((x) => x.kid === decodeURIComponent(mm[1]));
			if (!k) return err(res, 404, 'not_found', 'key not found');
			if (m === 'POST') {
				const b = stripUndef(await body(req));
				const created = { kid: b.key.kid, key: b.key, iat: b.iat ?? now, nbf: b.nbf ?? now, exp: b.exp ?? null, revoked_at: null, reason: null };
				k.exp = b.old_key_exp ?? k.exp;
				keys.push(created);
				return json(res, 201, created);
			}
			if (m === 'PUT') { const b = stripUndef(await body(req)); if ('exp' in b) k.exp = b.exp; return json(res, 200, k); }
			if (m === 'DELETE') {
				if (q.revoke === 'true') { k.revoked_at = now; k.reason = q.reason || null; } else { keys.splice(keys.indexOf(k), 1); }
				return json(res, 204, '');
			}
		}
	}

	// kms
	if (rp === '/kms' && m === 'GET') return json(res, 200, kmsState);
	if (rp === '/kms/alg' && m === 'PUT') { kmsState.alg = (await body(req)).trim(); return json(res, 200, kmsState); }
	if (rp === '/kms/rsa-key-len' && m === 'PUT') { kmsState.rsa_key_len = Number(await body(req)); return json(res, 200, kmsState); }
	if (rp === '/kms/rotation' && m === 'GET') return json(res, 200, kmsState.rotation);
	if (rp === '/kms/rotation' && m === 'PUT') { kmsState.rotation = stripUndef(await body(req)); return json(res, 200, kmsState.rotation); }
	if (rp === '/kms/rotation' && m === 'PATCH') { Object.assign(kmsState.rotation, stripUndef(await body(req))); return json(res, 200, kmsState.rotation); }
	if (rp === '/kms/rotate' && m === 'POST') return json(res, 202, '');

	// subordinate general config / policies
	if (rp === '/subordinates/config' && m === 'GET') return json(res, 200, subConfig);
	if (rp === '/subordinates/config' && m === 'PUT') { Object.assign(subConfig, stripUndef(await body(req))); return json(res, 200, subConfig); }
	if (rp === '/subordinates/config' && m === 'PATCH') { Object.assign(subConfig, stripUndef(await body(req))); return json(res, 200, subConfig); }
	if (rp === '/subordinates/config' && m === 'DELETE') { for (const k of Object.keys(subConfig)) delete subConfig[k]; return json(res, 204, ''); }
	if (rp === '/subordinates/constraints' && m === 'GET') return json(res, 200, generalConstraints);
	if (rp === '/subordinates/constraints' && m === 'PUT') { Object.assign(generalConstraints, stripUndef(await body(req))); return json(res, 200, generalConstraints); }
	if (rp === '/subordinates/constraints' && m === 'PATCH') { Object.assign(generalConstraints, stripUndef(await body(req))); return json(res, 200, generalConstraints); }
	if (rp === '/subordinates/constraints' && m === 'DELETE') { for (const k of Object.keys(generalConstraints)) delete generalConstraints[k]; return json(res, 204, ''); }
	if (rp === '/subordinates/metadata-policy' && m === 'GET') return json(res, 200, generalMetaPolicy);
	if (rp === '/subordinates/metadata-policy' && m === 'PUT') { Object.assign(generalMetaPolicy, stripUndef(await body(req))); return json(res, 200, generalMetaPolicy); }
	if (rp === '/subordinates/metadata-policy' && m === 'PATCH') { Object.assign(generalMetaPolicy, stripUndef(await body(req))); return json(res, 200, generalMetaPolicy); }
	if (rp === '/subordinates/metadata-policy' && m === 'DELETE') { for (const k of Object.keys(generalMetaPolicy)) delete generalMetaPolicy[k]; return json(res, 204, ''); }
	if (rp.startsWith('/subordinates/metadata-policy/') && m === 'PUT') {
		const et = decodeURIComponent(rp.slice('/subordinates/metadata-policy/'.length));
		generalMetaPolicy[et] = stripUndef(await body(req));
		return json(res, 200, generalMetaPolicy[et]);
	}
	if (rp === '/subordinates/metadata-policy-crit' && m === 'GET') return json(res, 200, critOps);
	if (rp === '/subordinates/metadata-policy-crit' && m === 'POST') { const name = String(await body(req)).trim(); if (!critOps.includes(name)) critOps.push(name); return json(res, 201, ''); }
	if (rp === '/subordinates/metadata-policy-crit' && m === 'PUT') { const arr = await body(req); critOps.length = 0; critOps.push(...arr); return json(res, 200, critOps); }
	{
		const mm = rp.match(/^\/subordinates\/metadata-policy-crit\/([^/]+)$/);
		if (mm) {
			const op = decodeURIComponent(mm[1]);
			const i = critOps.indexOf(op);
			if (i >= 0) critOps.splice(i, 1);
			return json(res, 204, '');
		}
	}

	// subordinates collection
	if (rp === '/subordinates' && m === 'GET') {
		let list = subordinates.filter((s) => {
			if (q.entity_type && !(s.registered_entity_types || []).includes(q.entity_type)) return false;
			if (q.status && s.status !== q.status) return false;
			return true;
		});
		return json(res, 200, list);
	}
	if (rp === '/subordinates' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.entity_id) return err(res, 400, 'invalid_request', 'entity_id required');
		if (subordinates.some((s) => s.entity_id === b.entity_id)) return err(res, 409, 'invalid_request', 'subordinate already exists');
		const status = b.status || 'active';
		if (status === 'active' && (!b.jwks || !b.jwks.keys || !b.jwks.keys.length)) return err(res, 400, 'invalid_request', 'active status requires at least one JWK');
		const created = { id: uid(), entity_id: b.entity_id, status, description: b.description || '', registered_entity_types: b.registered_entity_types || [], enable_jwks_update: !!b.enable_jwks_update, jwks_poll_interval: b.jwks_poll_interval || 0, jwks: b.jwks || { keys: [] }, metadata: {}, metadata_policy: {}, constraints: {}, additional_claims: {}, crit: [] };
		subordinates.push(created);
		audit('created', 'subordinate', created.id, { after: created });
		return json(res, 201, created);
	}

	// subordinate detail + nested routes
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			if (m === 'GET') return json(res, 200, sub);
			if (m === 'PUT') { const b = stripUndef(await body(req)); Object.assign(sub, b); sub.id = Number(sub.id); return json(res, 200, sub); }
			if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete sub[k] : (sub[k] = b[k]); return json(res, 200, sub); }
			if (m === 'DELETE') { subordinates.splice(subordinates.indexOf(sub), 1); return json(res, 204, ''); }
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/status$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			const b = stripUndef(await body(req));
			if (!b.status) return err(res, 400, 'invalid_request', 'status required');
			if (b.expected_status && sub.status !== b.expected_status) {
				return err(res, 409, 'conflict', `status changed under you: expected ${b.expected_status}, found ${sub.status}`);
			}
			if (b.status === 'active' && (!sub.jwks || !sub.jwks.keys || !sub.jwks.keys.length)) return err(res, 400, 'invalid_request', 'active status requires at least one JWK');
			const before = { ...sub };
			sub.status = b.status;
			audit('subordinate_status_replaced', 'subordinate', sub.id, { before, after: { ...sub } });
			return json(res, 200, sub);
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/enroll-check$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			if (process.env.MOCK_ENROLL_BUSY === '1') return err(res, 503, 'enroll_check_busy', 'too many enroll checks running');
			if (sub.entity_id.includes('norefuse')) return json(res, 200, { configured: true, ok: false, reason_code: 'refused', reason: 'entity rejected by checker', entity_types: sub.registered_entity_types });
			return json(res, 200, { configured: true, ok: true, entity_types: sub.registered_entity_types });
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/jwks$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			if (m === 'POST') { const jwk = stripUndef(await body(req)); sub.jwks = sub.jwks || { keys: [] }; sub.jwks.keys.push(jwk); return json(res, 201, sub.jwks); }
			if (m === 'PUT') { sub.jwks = stripUndef(await body(req)); return json(res, 200, sub.jwks); }
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/jwks\/([^/]+)$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			if (m === 'DELETE') {
				sub.jwks = sub.jwks || { keys: [] };
				sub.jwks.keys = sub.jwks.keys.filter((k) => k.kid !== decodeURIComponent(mm[2]));
				return json(res, 200, sub.jwks);
			}
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/(metadata|metadata-policy|constraints)$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			const key = mm[2];
			if (m === 'GET') return json(res, 200, sub[key] ?? {});
			if (m === 'PUT') { sub[key] = stripUndef(await body(req)); return json(res, 200, sub[key]); }
			if (m === 'PATCH') { sub[key] = { ...(sub[key] || {}), ...stripUndef(await body(req)) }; return json(res, 200, sub[key]); }
			if (m === 'DELETE') { sub[key] = {}; return json(res, 204, ''); }
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/metadata\/([^/]+)$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			const et = decodeURIComponent(mm[2]);
			if (m === 'PUT') { sub.metadata = sub.metadata || {}; sub.metadata[et] = stripUndef(await body(req)); return json(res, 200, sub.metadata[et]); }
		}
	}
	{
		const mm = rp.match(/^\/subordinates\/([^/]+)\/metadata-policy\/([^/]+)$/);
		if (mm) {
			const sub = findById(subordinates, mm[1]);
			if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
			const et = decodeURIComponent(mm[2]);
			if (m === 'PUT') { sub.metadata_policy = sub.metadata_policy || {}; sub.metadata_policy[et] = stripUndef(await body(req)); return json(res, 200, sub.metadata_policy[et]); }
		}
	}
	if (rp.match(/^\/subordinates\/[^/]+\/statement$/) && m === 'GET') {
		const sub = findById(subordinates, rp.split('/')[2]);
		if (!sub) return err(res, 404, 'not_found', 'subordinate not found');
		return json(res, 200, { iss: 'https://example.org', sub: sub.entity_id, iat: now, exp: now + 86400, jwks: sub.jwks, metadata_policy: sub.metadata_policy });
	}

	// trust anchors
	if (rp === '/trust-anchors' && m === 'GET') return json(res, 200, trustAnchors);
	if (rp === '/trust-anchors' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.entity_id) return err(res, 400, 'invalid_request', 'entity_id required');
		if (trustAnchors.some((t) => t.entity_id === b.entity_id)) return err(res, 409, 'invalid_request', 'trust anchor already exists');
		const created = { id: uid(), entity_id: b.entity_id, enable_jwks_update: !!b.enable_jwks_update, key_poll_interval: b.key_poll_interval || 0, jwks: b.jwks || undefined };
		trustAnchors.push(created);
		audit('created', 'trust_anchor', created.id, { after: created });
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/trust-anchors\/([^/]+)$/);
		if (mm) {
			const ta = findById(trustAnchors, mm[1]);
			if (!ta) return err(res, 404, 'not_found', 'trust anchor not found');
			if (m === 'GET') return json(res, 200, ta);
			if (m === 'PUT') { Object.assign(ta, stripUndef(await body(req))); return json(res, 200, ta); }
			if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete ta[k] : (ta[k] = b[k]); return json(res, 200, ta); }
			if (m === 'DELETE') { trustAnchors.splice(trustAnchors.indexOf(ta), 1); return json(res, 204, ''); }
		}
	}

	// trust marks: types / issuers / owners
	if (rp === '/trust-marks/types' && m === 'GET') return json(res, 200, trustMarkTypes);
	if (rp === '/trust-marks/types' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.trust_mark_type) return err(res, 400, 'invalid_request', 'trust_mark_type required');
		const created = { id: uid(), trust_mark_type: b.trust_mark_type, description: b.description || '', trust_mark_issuers: [], trust_mark_owner: null };
		trustMarkTypes.push(created);
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/trust-marks\/types\/([^/]+)$/);
		if (mm) {
			const t = findById(trustMarkTypes, mm[1]);
			if (!t) return err(res, 404, 'not_found', 'trust mark type not found');
			if (m === 'GET') return json(res, 200, t);
			if (m === 'PUT') { const b = stripUndef(await body(req)); if (b.trust_mark_type) t.trust_mark_type = b.trust_mark_type; Object.assign(t, b); return json(res, 200, t); }
			if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete t[k] : (t[k] = b[k]); return json(res, 200, t); }
			if (m === 'DELETE') { trustMarkTypes.splice(trustMarkTypes.indexOf(t), 1); return json(res, 204, ''); }
		}
	}
	if (rp === '/trust-marks/issuers' && m === 'GET') return json(res, 200, trustMarkIssuers);
	if (rp === '/trust-marks/issuers' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.issuer) return err(res, 400, 'invalid_request', 'issuer required');
		const created = { id: uid(), issuer: b.issuer, description: b.description || '', trust_mark_types: [] };
		trustMarkIssuers.push(created);
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/trust-marks\/issuers\/([^/]+)$/);
		if (mm) {
			const t = findById(trustMarkIssuers, mm[1]);
			if (!t) return err(res, 404, 'not_found', 'issuer not found');
			if (m === 'GET') return json(res, 200, t);
			if (m === 'PUT') { Object.assign(t, stripUndef(await body(req))); return json(res, 200, t); }
			if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete t[k] : (t[k] = b[k]); return json(res, 200, t); }
			if (m === 'DELETE') { trustMarkIssuers.splice(trustMarkIssuers.indexOf(t), 1); return json(res, 204, ''); }
		}
	}
	if (rp === '/trust-marks/owners' && m === 'GET') return json(res, 200, trustMarkOwners);
	if (rp === '/trust-marks/owners' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.entity_id || !b.jwks) return err(res, 400, 'invalid_request', 'entity_id and jwks required');
		const created = { id: uid(), entity_id: b.entity_id, jwks: b.jwks, description: '', trust_mark_types: [] };
		trustMarkOwners.push(created);
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/trust-marks\/owners\/([^/]+)$/);
		if (mm) {
			const t = findById(trustMarkOwners, mm[1]);
			if (!t) return err(res, 404, 'not_found', 'owner not found');
			if (m === 'GET') return json(res, 200, t);
			if (m === 'PUT') { Object.assign(t, stripUndef(await body(req))); return json(res, 200, t); }
			if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete t[k] : (t[k] = b[k]); return json(res, 200, t); }
			if (m === 'DELETE') { trustMarkOwners.splice(trustMarkOwners.indexOf(t), 1); return json(res, 204, ''); }
		}
	}

	// issuance specs + subjects
	if (rp === '/trust-marks/issuance-spec' && m === 'GET') return json(res, 200, issuanceSpecs);
	if (rp === '/trust-marks/issuance-spec' && m === 'POST') {
		const b = stripUndef(await body(req));
		if (!b.trust_mark_type) return err(res, 400, 'invalid_request', 'trust_mark_type required');
		const created = { id: uid(), ...b };
		issuanceSpecs.push(created);
		return json(res, 201, created);
	}
	{
		const mm = rp.match(/^\/trust-marks\/issuance-spec\/([^/]+)$/);
		if (mm) {
			const t = findById(issuanceSpecs, mm[1]);
			if (!t) return err(res, 404, 'not_found', 'issuance spec not found');
			if (m === 'GET') return json(res, 200, t);
			if (m === 'PUT') { const b = stripUndef(await body(req)); Object.assign(t, b); return json(res, 200, t); }
			if (m === 'PATCH') { Object.assign(t, stripUndef(await body(req))); return json(res, 200, t); }
			if (m === 'DELETE') { issuanceSpecs.splice(issuanceSpecs.indexOf(t), 1); return json(res, 204, ''); }
		}
	}
	{
		const mm = rp.match(/^\/trust-marks\/issuance-spec\/([^/]+)\/subjects$/);
		if (mm) {
			const specId = mm[1];
			if (!findById(issuanceSpecs, specId)) return err(res, 404, 'not_found', 'issuance spec not found');
			subjectsBySpec[specId] = subjectsBySpec[specId] || [];
			if (m === 'GET') {
				let list = subjectsBySpec[specId];
				if (q.status) list = list.filter((s) => s.status === q.status);
				return json(res, 200, list);
			}
			if (m === 'POST') {
				const b = stripUndef(await body(req));
				if (!b.entity_id || !b.status) return err(res, 400, 'invalid_request', 'entity_id and status required');
				const created = { id: uid(), ...b };
				subjectsBySpec[specId].push(created);
				return json(res, 201, created);
			}
		}
	}
	{
		const mm = rp.match(/^\/trust-marks\/issuance-spec\/([^/]+)\/subjects\/([^/]+)$/);
		if (mm) {
			const list = subjectsBySpec[mm[1]] || [];
			const s = list.find((x) => String(x.id) === mm[2]);
			if (!s) return err(res, 404, 'not_found', 'subject not found');
			if (m === 'GET') return json(res, 200, s);
			if (m === 'PUT') { const b = stripUndef(await body(req)); Object.assign(s, b); return json(res, 200, s); }
			if (m === 'PATCH') { const b = stripUndef(await body(req)); for (const k of Object.keys(b)) b[k] === null ? delete s[k] : (s[k] = b[k]); return json(res, 200, s); }
			if (m === 'DELETE') { list.splice(list.indexOf(s), 1); return json(res, 204, ''); }
		}
	}

	// instances
	if (rp === '/trust-marks/instances' && m === 'GET') {
		let list = instances.map((i) => ({ ...i, state: statusOf(i) }));
		if (q.trust_mark_type) list = list.filter((i) => i.trust_mark_type === q.trust_mark_type);
		if (q.sub) list = list.filter((i) => i.subject === q.sub);
		if (q.state) list = list.filter((i) => i.state === q.state);
		const { items, total } = paginate(list, q);
		return json(res, 200, { instances: items, pagination: { total, limit: Number(q.limit || 50), offset: Number(q.offset || 0) } });
	}

	return err(res, 404, 'not_found', `unknown path ${m} ${rp}`);
});

function audit(type, resource_type, resource_id, data) {
	auditEvents.unshift({
		id: auditId++,
		timestamp: now,
		type,
		resource_type,
		resource_id: String(resource_id),
		entity_id: data.entity_id ?? null,
		actor: 'admin',
		auth_method: 'basic',
		message: null,
		outcome: 'success',
		http_method: 'POST',
		http_path: `/api/admin/v2/${resource_type}s`,
		request_id: null,
		data_before: data.before,
		data_after: data.after
	});
}

server.listen(PORT, () => {
	const supportedCount = Object.values(FEATURE_STATES).filter((s) => s === 'supported').length;
	const disabledCount = Object.values(FEATURE_STATES).filter((s) => s === 'disabled').length;
	console.log(
		`mock admin API on :${PORT} · ${supportedCount} supported / ${disabledCount} disabled / ` +
			`${ALL_FEATURES.length - supportedCount - disabledCount} unsupported · auth=${AUTH}`
	);
	if (process.env.MOCK_FEATURES) console.log(`  supported set: ${[...SUPPORTED].join(', ')}`);
	if (DISABLED.size) console.log(`  disabled: ${[...DISABLED].join(', ')}`);
});
