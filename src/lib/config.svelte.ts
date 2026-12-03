// App configuration, read at runtime from /config.yaml (served from static/).
//
// This replaces the old VITE_ env vars: values are parsed from YAML and merged
// over built-in defaults, so the file can be partial and can express nested,
// structured options that don't fit flat env strings. Because it's shipped as
// a static file, it can also be edited on an existing deployment without a
// rebuild.
//
// Reads are reactive: components read config().value.* and re-render if the
// store changes. loadConfig() is safe to call repeatedly (runs once).
//
// The file is parsed once at this boundary; shape checks are done per used
// property (typeof / `in`), per project convention. Optional structured
// sections should be validated here the same way.

import { parse } from 'yaml';

export interface AdminConfig {
	/** Base URL of the Federation Admin API, everything up to "/api/admin/v2". */
	apiBase: string;
}

export interface AuthConfig {
	/** Auth method the login screen uses (fixed by config, not user-selectable). */
	method: 'basic' | 'token';
	/** Header used for token auth. */
	tokenHeader: string;
	/** Prefix prepended before the token on the auth header (empty = raw token). */
	tokenPrefix: string;
}

export interface FresnelConfig {
	admin: AdminConfig;
	auth: AuthConfig;
	theme: ThemeConfig;
}

export interface ThemeConfig {
	/** Accent color (any CSS color). Drives links, active states, primary buttons, highlights. */
	accent: string;
}

const DEFAULTS: FresnelConfig = {
	admin: { apiBase: 'http://localhost:8765/api/admin/v2' },
	auth: { method: 'basic', tokenHeader: 'Authorization', tokenPrefix: 'Bearer' },
	theme: { accent: '#F59E0B' }
};

interface ConfigState {
	value: FresnelConfig;
	/** True once /config.yaml has been fetched (or its absence established). */
	ready: boolean;
	/** Non-null when the config file failed to load or parse; defaults still apply. */
	loadError: string | null;
}

const state = $state<ConfigState>({ value: structuredClone(DEFAULTS), ready: false, loadError: null });

/** Reactive config box; read `.value` and gate rendering on `.ready`. */
export function config(): ConfigState {
	return state;
}

/** A non-empty string field under `section[name]`, or the default. */
function pickString(section: unknown, name: string, fallback: string): string {
	const s = section as Record<string, unknown> | null;
	const v = s?.[name];
	return typeof v === 'string' && v !== '' ? v : fallback;
}

/** An enum-valued field under `section[name]`, or the default. */
function pickEnum<E extends string>(section: unknown, name: string, allowed: readonly E[], fallback: E): E {
	const v = (section as Record<string, unknown> | null)?.[name];
	return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as E) : fallback;
}

/** Parse /config.yaml (structured, partial) and merge over the defaults. */
function parseConfig(raw: unknown): FresnelConfig {
	const root = raw as Record<string, unknown> | null;
	return {
		admin: { apiBase: pickString(root?.admin, 'apiBase', DEFAULTS.admin.apiBase) },
		auth: {
			method: pickEnum(root?.auth, 'method', ['basic', 'token'], DEFAULTS.auth.method),
			tokenHeader: pickString(root?.auth, 'tokenHeader', DEFAULTS.auth.tokenHeader),
			tokenPrefix: pickString(root?.auth, 'tokenPrefix', DEFAULTS.auth.tokenPrefix)
		},
		theme: { accent: pickString(root?.theme, 'accent', DEFAULTS.theme.accent) }
	};
}

let loading = false;

/** Fetch /config.yaml once and merge it over the defaults. Resolves when ready. */
export async function loadConfig(): Promise<void> {
	if (state.ready || loading) return;
	loading = true;
	try {
		const res = await fetch('/config.yaml', { cache: 'no-store' });
		if (res.ok) state.value = parseConfig(parse(await res.text()));
		state.loadError = res.ok ? null : `config.yaml: HTTP ${res.status}`;
	} catch (e) {
		state.loadError = String(e);
	} finally {
		state.value.admin.apiBase = state.value.admin.apiBase.replace(/\/+$/, '');
		// The accent drives every theme derivative (color-mix in app.css); set it
		// on the root so the whole stylesheet follows the configured color.
		document.documentElement.style.setProperty('--accent', state.value.theme.accent);
		state.ready = true;
		loading = false;
	}
}
