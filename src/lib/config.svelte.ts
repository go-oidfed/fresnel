// App configuration, read at runtime from /config.yaml (served from static/).
//
// This replaces the old VITE_ env vars: values are parsed from YAML and merged
// over built-in defaults, so the file can be partial and can express nested,
// structured options that don't fit flat env strings. Because it's shipped as
// a static file, it can also be edited on an existing deployment without a
// rebuild.
//
// The config describes one or more deployments (admin API endpoints). Each has
// apiBase plus its own auth method and theme accent; `auth`/`theme` at the top
// level act as shared defaults any deployment may override. When several
// deployments are configured the login screen offers a picker; a single one is
// active immediately. The active deployment (`config().value.endpoint`) drives
// every request, the login method, and the accent color.
//
// Reads are reactive: components read config().value.* and re-render if the
// store changes. loadConfig() is safe to call repeatedly (runs once).
//
// The file is parsed once at this boundary; shape checks are done per used
// property (typeof / `in`), per project convention. Optional structured
// sections should be validated here the same way.

import { parse } from 'yaml';

export interface AuthConfig {
	/** Auth method the login screen uses for this deployment. */
	method: 'basic' | 'token';
	/** Header used for token auth. */
	tokenHeader: string;
	/** Prefix prepended before the token on the auth header (empty = raw token). */
	tokenPrefix: string;
}

export interface ThemeConfig {
	/** Accent color (any CSS color). Drives links, active states, primary buttons, highlights. */
	accent: string;
}

export interface DeploymentConfig {
	/** Human-readable name shown in the login-screen picker. */
	name: string;
	/** Base URL of the Federation Admin API, everything up to "/api/admin/v2". */
	apiBase: string;
	auth: AuthConfig;
	theme: ThemeConfig;
}

export interface FresnelConfig {
	/** Every configured endpoint (always at least one). */
	deployments: DeploymentConfig[];
	/** The active endpoint — requests, login, and theme follow this one. */
	endpoint: DeploymentConfig;
}

const DEFAULT_AUTH: AuthConfig = { method: 'basic', tokenHeader: 'Authorization', tokenPrefix: 'Bearer' };
const DEFAULT_THEME: ThemeConfig = { accent: '#F59E0B' };
const DEFAULT_API_BASE = 'http://localhost:8765/api/admin/v2';

/** sessionStorage key holding the last-picked endpoint apiBase (per tab). */
const ENDPOINT_KEY = 'fed-admin-endpoint';

interface ConfigState {
	value: FresnelConfig;
	/** True once /config.yaml has been fetched (or its absence established). */
	ready: boolean;
	/** Non-null when the config file failed to load or parse; defaults still apply. */
	loadError: string | null;
}

const state = $state<ConfigState>({
	value: {
		deployments: [],
		endpoint: {
			name: '',
			apiBase: DEFAULT_API_BASE,
			auth: { ...DEFAULT_AUTH },
			theme: { ...DEFAULT_THEME }
		}
	},
	ready: false,
	loadError: null
});

/** Reactive config box; read `.value` and gate rendering on `.ready`. */
export function config(): ConfigState {
	return state;
}

// --- endpoint-change listeners -------------------------------------------------

type EndpointChangeListener = () => void;
const endpointChangeListeners: EndpointChangeListener[] = [];

/**
 * Subscribe to changes of the active endpoint (initial load or user pick).
 * Returns an unsubscribe function. Auth and info reload their stored state on
 * these events.
 */
export function onEndpointChange(fn: EndpointChangeListener): () => void {
	endpointChangeListeners.push(fn);
	return () => {
		const i = endpointChangeListeners.indexOf(fn);
		if (i >= 0) endpointChangeListeners.splice(i, 1);
	};
}

function fireEndpointChange(): void {
	for (const fn of endpointChangeListeners) fn();
}

// --- parsing --------------------------------------------------------------------

/** A non-empty string field under `section[name]`, or the fallback. */
function pickString(section: unknown, name: string, fallback: string): string {
	const s = section as Record<string, unknown> | null;
	const v = s?.[name];
	return typeof v === 'string' && v !== '' ? v : fallback;
}

/** An enum-valued field under `section[name]`, or the fallback. */
function pickEnum<E extends string>(section: unknown, name: string, allowed: readonly E[], fallback: E): E {
	const v = (section as Record<string, unknown> | null)?.[name];
	return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as E) : fallback;
}

function parseAuth(section: unknown, defaults: AuthConfig): AuthConfig {
	return {
		method: pickEnum(section, 'method', ['basic', 'token'], defaults.method),
		tokenHeader: pickString(section, 'tokenHeader', defaults.tokenHeader),
		tokenPrefix: pickString(section, 'tokenPrefix', defaults.tokenPrefix)
	};
}

function parseTheme(section: unknown, defaults: ThemeConfig): ThemeConfig {
	return { accent: pickString(section, 'accent', defaults.accent) };
}

function normalizeBase(url: string): string {
	return url.replace(/\/+$/, '');
}

/** Fallback display name: the apiBase host, or an index label. */
function nameFor(apiBase: string, index: number): string {
	try {
		const host = new URL(apiBase).host;
		return host ? host : `Deployment ${index + 1}`;
	} catch {
		return `Deployment ${index + 1}`;
	}
}

function parseDeployment(sec: unknown, index: number, gAuth: AuthConfig, gTheme: ThemeConfig): DeploymentConfig {
	const s = sec as Record<string, unknown> | null;
	const apiBase = normalizeBase(pickString(s, 'apiBase', DEFAULT_API_BASE));
	return {
		name: pickString(s, 'name', '') || nameFor(apiBase, index),
		apiBase,
		auth: parseAuth(s?.auth, gAuth),
		theme: parseTheme(s?.theme, gTheme)
	};
}

/**
 * Parse /config.yaml (structured, partial) into deployments. A legacy file that
 * only has top-level `admin.apiBase` (+ auth/theme) is treated as a single
 * deployment; a missing file falls back to the built-in default endpoint.
 */
function parseConfig(raw: unknown): DeploymentConfig[] {
	const root = raw as Record<string, unknown> | null;

	// Shared defaults for any deployment that omits the section.
	const gAuth = parseAuth(root?.auth, DEFAULT_AUTH);
	const gTheme = parseTheme(root?.theme, DEFAULT_THEME);

	if (Array.isArray(root?.deployments) && root.deployments.length > 0) {
		return root.deployments.map((d, i) => parseDeployment(d, i, gAuth, gTheme));
	}

	// Legacy single-endpoint spelling: top-level admin.apiBase.
	const legacyBase = (root?.admin as Record<string, unknown> | null)?.apiBase;
	if (typeof legacyBase === 'string' && legacyBase !== '') {
		const apiBase = normalizeBase(legacyBase);
		return [{ name: nameFor(apiBase, 0), apiBase, auth: gAuth, theme: gTheme }];
	}

	// No config file: built-in default.
	return [parseDeployment({ apiBase: DEFAULT_API_BASE }, 0, DEFAULT_AUTH, DEFAULT_THEME)];
}

/** The last-picked endpoint (per tab), or the first deployment. */
function restoreEndpoint(deployments: DeploymentConfig[]): DeploymentConfig {
	try {
		const stored = sessionStorage.getItem(ENDPOINT_KEY);
		const found = stored ? deployments.find((d) => d.apiBase === stored) : undefined;
		if (found) return found;
	} catch {
		// sessionStorage unavailable (private mode?): first deployment
	}
	return deployments[0];
}

/** The accent drives every theme derivative (color-mix in app.css); set it on
 * the root so the whole stylesheet follows the active endpoint's theme. */
function applyTheme(accent: string): void {
	document.documentElement.style.setProperty('--accent', accent);
}

/**
 * Switch the active endpoint (login-screen picker). No-op when the apiBase is
 * not among the configured deployments.
 */
export function selectEndpoint(apiBase: string): void {
	const ep = state.value.deployments.find((d) => d.apiBase === normalizeBase(apiBase));
	if (!ep) return;
	state.value.endpoint = ep;
	try {
		sessionStorage.setItem(ENDPOINT_KEY, ep.apiBase);
	} catch {
		// non-persistent selection is fine
	}
	applyTheme(ep.theme.accent);
	fireEndpointChange();
}

let loading = false;

/** Fetch /config.yaml once and merge it over the defaults. Resolves when ready. */
export async function loadConfig(): Promise<void> {
	if (state.ready || loading) return;
	loading = true;
	try {
		const res = await fetch('/config.yaml', { cache: 'no-store' });
		if (res.ok) {
			const deployments = parseConfig(parse(await res.text()));
			state.value.deployments = deployments;
			state.value.endpoint = restoreEndpoint(deployments);
		}
		state.loadError = res.ok ? null : `config.yaml: HTTP ${res.status}`;
	} catch (e) {
		state.loadError = String(e);
	} finally {
		applyTheme(state.value.endpoint.theme.accent);
		state.ready = true;
		loading = false;
		fireEndpointChange();
	}
}
