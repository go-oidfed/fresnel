// Session auth state: HTTP Basic, a pasted (service) token, or a session token
// obtained from POST /login. Persisted to sessionStorage.
//
// With an instance that reports `auth:session_tokens`, username+password login
// calls POST /login and stores the returned session bearer token; further
// requests carry `Authorization: Bearer <token>`. Logout revokes it via
// POST /logout. Older instances without the endpoint fall back to the legacy
// flow (validate against GET /info, then attach Basic on every request).
// `token` mode takes a pasted service token and sends it per the configured
// auth header.
//
// State lives in a non-exported $state object (exported state may not be
// reassigned); components read it through useAuth(), which returns the
// reactive object.
import { config, onEndpointChange } from '#lib/config.svelte.ts';
import { ApiError, toApiError } from './errors';
import type { Info } from './types';

export type AuthMode = 'basic' | 'token';

export interface AuthState {
	mode: 'session' | 'basic' | 'token';
	user: string; // session/basic: username; token: free label for display
	credential: string; // session: the access token; basic: password; token: the token
	baseUrl: string;
	/** apiBase of the deployment this session belongs to (sessions never leak across endpoints). */
	endpoint: string;
	/** Session-token expiry (epoch ms); undefined for basic/token auth. */
	expiresAt?: number;
}

const STORAGE_KEY = 'fed-admin-auth';

const authEndpoint = () => config().value.endpoint.apiBase;

function load(): AuthState | null {
	if (!config().ready) return null;
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const v = JSON.parse(raw) as AuthState;
		if (
			typeof v?.credential === 'string' &&
			(v.mode === 'session' || v.mode === 'basic' || v.mode === 'token') &&
			(v.endpoint ?? '') === authEndpoint()
		) {
			return v;
		}
		return null;
	} catch {
		return null;
	}
}

interface AuthStateBox {
	value: AuthState | null;
}

const _auth = $state<AuthStateBox>({ value: load() });

/** Reactive session state; read `.value`. */
export function useAuth(): AuthStateBox {
	return _auth;
}

function persist(): void {
	if (_auth.value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(_auth.value));
	else sessionStorage.removeItem(STORAGE_KEY);
}

// A session belongs to one endpoint; when the active endpoint changes (login
// screen picker) reload from storage — the previous endpoint's session must
// not carry over. Also fires once after /config.yaml resolves, when load()
// can finally match the stored endpoint.
onEndpointChange(() => {
	_auth.value = load();
});

export function isAuthenticated(): boolean {
	return _auth.value !== null;
}

/** The auth header for the current session, or {} when unauthenticated. */
export function authHeaders(): Record<string, string> {
	const a = _auth.value;
	if (!a) return {};
	if (a.mode === 'session') return { Authorization: 'Bearer ' + a.credential };
	if (a.mode === 'token') {
		const { tokenHeader, tokenPrefix } = config().value.endpoint.auth;
		if (tokenHeader.toLowerCase() === 'authorization') {
			const prefix = tokenPrefix ? `${tokenPrefix} ` : '';
			return { Authorization: prefix + a.credential };
		}
		return { [tokenHeader]: a.credential };
	}
	return { Authorization: 'Basic ' + btoa(`${a.user}:${a.credential}`) };
}

/** Explicit header for probing before the session exists (login screen). */
function probeHeaders(mode: AuthMode, user: string, credential: string): Record<string, string> {
	if (mode === 'basic') return { Authorization: 'Basic ' + btoa(`${user}:${credential}`) };
	const { tokenHeader, tokenPrefix } = config().value.endpoint.auth;
	if (tokenHeader.toLowerCase() === 'authorization') {
		const prefix = tokenPrefix ? `${tokenPrefix} ` : '';
		return { Authorization: prefix + credential };
	}
	return { [tokenHeader]: credential };
}

export interface LoginResult {
	ok: boolean;
	info?: Info;
	error?: string; // ApiError description when validation failed
	challenged?: boolean; // false when the instance's /info answers 200 even without auth
	verified?: boolean; // with a public /info: whether an authed probe confirmed the credentials
	session?: boolean; // true when login used the POST /login session-token flow
}

type ProbeResult = 'verified' | 'invalid' | 'unknown';

/**
 * Login entry point. `mode` comes from config: 'basic' (username + password)
 * first tries POST /login for a session token and falls back to legacy Basic
 * probing when the instance has no session-token endpoint; 'token' attaches a
 * pasted (service) token. Never throws: failures come back as {ok:false}.
 */
export async function login(
	baseUrl: string,
	mode: AuthMode,
	user: string,
	credential: string
): Promise<LoginResult> {
	const base = baseUrl.replace(/\/+$/, '');
	if (!credential) return { ok: false, error: 'credential is empty', challenged: true };
	if (mode === 'basic' && !user) return { ok: false, error: 'username is empty', challenged: true };

	if (mode === 'basic') {
		const session = await trySessionLogin(base, user, credential);
		if (session.available) {
			if (session.error) return { ok: false, error: session.error, challenged: true };
			_auth.value = {
				mode: 'session',
				user,
				credential: session.accessToken as string,
				baseUrl: base,
				endpoint: authEndpoint(),
				expiresAt: Date.now() + (session.expiresIn ?? 0) * 1000
			};
			persist();
			return { ok: true, challenged: true, verified: true, session: true };
		}
		// No /login endpoint on this instance: legacy Basic on every request.
		return legacyLogin(base, 'basic', user, credential);
	}
	return legacyLogin(base, 'token', user, credential);
}

/**
 * POST /login with Basic credentials. Returns {available:false} when the
 * instance has no session-token endpoint (404/405), an error for 401/429
 * and malformed responses, or the session token data on success.
 */
async function trySessionLogin(
	base: string,
	username: string,
	password: string
): Promise<{ available: boolean; accessToken?: string; expiresIn?: number; error?: string }> {
	try {
		const res = await fetch(`${base}/login`, {
			method: 'POST',
			headers: { Authorization: 'Basic ' + btoa(`${username}:${password}`) }
		});
		if (res.status === 404 || res.status === 405) return { available: false };
		const err = await toApiError(res);
		if (err) {
			if (err.status === 401) return { available: true, error: 'authentication failed (401)' };
			if (err.status === 429) {
				return { available: true, error: 'too many failed login attempts — wait and retry' };
			}
			return { available: true, error: err.description || err.code || `HTTP ${err.status}` };
		}
		const body = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
		if (typeof body.access_token !== 'string' || !body.access_token) {
			return { available: true, error: 'login response is missing access_token' };
		}
		const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : undefined;
		return { available: true, accessToken: body.access_token, expiresIn };
	} catch (e) {
		return { available: true, error: e instanceof Error ? e.message : String(e) };
	}
}

/**
 * Legacy login: validate credentials against /info (the only public-ish probe
 * the old contract offers) and store them for per-request attachment.
 */
async function legacyLogin(baseUrl: string, mode: AuthMode, user: string, credential: string): Promise<LoginResult> {
	const base = baseUrl.replace(/\/+$/, '');
	const url = `${base}/info`;
	const headers = probeHeaders(mode, user, credential);
	try {
		const res = await fetch(url, { headers });
		if (res.status === 401) {
			return { ok: false, error: 'authentication failed (401)', challenged: true };
		}
		if (res.status === 403) {
			return { ok: false, error: 'forbidden (403)', challenged: true };
		}
		const err = await toApiError(res);
		if (err) {
			if (err.status === 401) return { ok: false, error: 'authentication failed (401)', challenged: true };
			return { ok: false, error: err.description || err.code || `HTTP ${err.status}`, challenged: true };
		}
		const info = (await res.json()) as Info;

		// Is /info itself protected? If yes, the 200 above already validated the
		// credentials. If not, validate via an authenticated probe.
		let challenged = true;
		try {
			const bare = await fetch(url);
			challenged = !bare.ok || bare.status !== 200;
		} catch {
			challenged = true;
		}

		let verified = true;
		if (!challenged) {
			const probe = await probeAuthenticated(base, headers);
			if (probe === 'invalid') {
				return { ok: false, error: 'authentication failed (401)', challenged: false };
			}
			verified = probe === 'verified';
		}

		_auth.value = {
			mode,
			user: mode === 'token' ? credential : user,
			credential,
			baseUrl: base,
			endpoint: authEndpoint()
		};
		persist();
		return { ok: true, info, challenged, verified };
	} catch (e) {
		if (e instanceof ApiError) return { ok: false, error: e.description || e.code };
		return { ok: false, error: e instanceof Error ? e.message : String(e) };
	}
}

async function probeAuthenticated(base: string, headers: Record<string, string>): Promise<ProbeResult> {
	// Common GET-only endpoints; 401 is the only hard "invalid credentials".
	for (const path of ['/keys', '/auditlog']) {
		try {
			const res = await fetch(`${base}${path}`, { headers });
			if (res.status === 401 || res.status === 403) return 'invalid';
			if (res.ok) return 'verified';
		} catch {
			// network failure: try the next probe
		}
	}
	return 'unknown';
}

/** Verifies the live session still works (checks /info with stored auth). */
export async function checkSession(): Promise<{ ok: boolean; info?: Info; error?: string }> {
	const a = _auth.value;
	if (!a) return { ok: false, error: 'not logged in' };
	try {
		const res = await fetch(`${config().value.endpoint.apiBase}/info`, { headers: authHeaders() });
		if (res.status === 401) return { ok: false, error: 'session expired (401)' };
		const err = await toApiError(res);
		if (err) return { ok: false, error: err.description || err.code || `HTTP ${err.status}` };
		return { ok: true, info: (await res.json()) as Info };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : String(e) };
	}
}

/**
 * Sign out: revokes a session token via POST /logout (best effort), then
 * clears the local session.
 */
export async function logout(): Promise<void> {
	const a = _auth.value;
	if (a?.mode === 'session') {
		try {
			await fetch(`${config().value.endpoint.apiBase}/logout`, {
				method: 'POST',
				headers: { Authorization: 'Bearer ' + a.credential },
				signal: AbortSignal.timeout(5000)
			});
		} catch {
			// revocation failed; the local session is cleared regardless
		}
	}
	_auth.value = null;
	persist();
}
