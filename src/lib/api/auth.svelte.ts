// Session auth state: HTTP Basic or token header, persisted to sessionStorage.
// The login screen validates credentials by calling GET /info with the header
// attached (the only public-ish probe the API offers); 200 = accepted, 401 =
// retry. Instances whose /info does not require auth accept anything here —
// the login screen reports that explicitly.
//
// State lives in a non-exported $state object (exported state may not be
// reassigned); components read it through useAuth(), which returns the
// reactive object.
import { config } from '$lib/config.svelte';
import { ApiError, toApiError } from './errors';
import type { Info } from './types';

export type AuthMode = 'basic' | 'token';

export interface AuthState {
	mode: AuthMode;
	user: string; // basic: username; token: free label for display
	credential: string; // basic: password; token: the token
	baseUrl: string;
}

const STORAGE_KEY = 'fed-admin-auth';

function load(): AuthState | null {
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const v = JSON.parse(raw) as AuthState;
		if (typeof v?.mode === 'string' && typeof v?.credential === 'string') return v;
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

export function isAuthenticated(): boolean {
	return _auth.value !== null;
}

/** The auth header for the current session, or {} when unauthenticated. */
export function authHeaders(): Record<string, string> {
	const a = _auth.value;
	if (!a) return {};
	if (a.mode === 'basic') {
		return { Authorization: 'Basic ' + btoa(`${a.user}:${a.credential}`) };
	}
	const { tokenHeader, tokenPrefix } = config().value.auth;
	if (tokenHeader.toLowerCase() === 'authorization') {
		const prefix = tokenPrefix ? `${tokenPrefix} ` : '';
		return { Authorization: prefix + a.credential };
	}
	return { [tokenHeader]: a.credential };
}

/** Explicit header for probing before the session exists (login screen). */
function probeHeaders(mode: AuthMode, user: string, credential: string): Record<string, string> {
	if (mode === 'basic') return { Authorization: 'Basic ' + btoa(`${user}:${credential}`) };
	const { tokenHeader, tokenPrefix } = config().value.auth;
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
}

type ProbeResult = 'verified' | 'invalid' | 'unknown';

/**
 * Validates credentials against a base URL. With a protected /info the /info
 * 200 already proves them; with a public /info (capability discovery should be
 * unauthenticated) it probes an authenticated endpoint instead, so wrong
 * credentials still get rejected at login. Never throws: failures come back as
 * {ok:false, error}.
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

		_auth.value = { mode, user: mode === 'token' ? credential : user, credential, baseUrl: base };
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
		const res = await fetch(`${config().value.admin.apiBase}/info`, { headers: authHeaders() });
		if (res.status === 401) return { ok: false, error: 'session expired (401)' };
		const err = await toApiError(res);
		if (err) return { ok: false, error: err.description || err.code || `HTTP ${err.status}` };
		return { ok: true, info: (await res.json()) as Info };
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : String(e) };
	}
}

export function logout(): void {
	_auth.value = null;
	persist();
}
