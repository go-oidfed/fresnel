// Capability discovery: GET /info loaded once per session; every nav item and
// feature-dependent control reads the derived feature set.
//
// State lives in a non-exported $state object; components read it through
// useInfo() (returning the reactive object) and use hasFeature().
import { apiFetch } from './client';
import { onEndpointChange } from '#lib/config.svelte.ts';
import type { Feature, FeatureState, Info, Privileges } from './types';

export interface InfoState {
	info: Info | null;
	loading: boolean;
	error: string | null;
}

const _info = $state<InfoState>({ info: null, loading: false, error: null });

/** Reactive instance info; read `.info` / `.loading` / `.error`. */
export function useInfo(): InfoState {
	return _info;
}

/**
 * State of a feature as reported by /info. Features absent from the map count
 * as 'unsupported' (an instance built against an older contract revision cannot
 * know newer features). null (un-gated entry) reads as 'supported'.
 */
export function featureState(f: string | undefined | null): FeatureState {
	if (!f) return 'supported';
	const state = (_info.info?.features ?? {})[f as Feature];
	return state === 'supported' || state === 'disabled' || state === 'unsupported' ? state : 'unsupported';
}

/** True only for features reported as `supported` (implemented and functional). */
export function hasFeature(f: string | undefined | null): boolean {
	return featureState(f) === 'supported';
}

/** The caller's effective per-group privileges (ro|rw) from /info, or null. */
export function privileges(): Privileges | null {
	return _info.info?.privileges ?? null;
}

/**
 * Whether the caller may mutate a privilege route-group (rw). When /info does
 * not report privileges (old instance) or the group is absent, the backend
 * treats the principal as a legacy full admin — allow and let the API decide.
 */
export function canWrite(group: string): boolean {
	const p = _info.info?.privileges;
	if (!p) return true;
	return (p[group] ?? 'rw') === 'rw';
}

/**
 * Whether the caller may read a privilege route-group (ro or rw). Absent /
 * unreported privileges (legacy full admin, or open bootstrap) allow every
 * group; a reported group the caller holds neither ro nor rw for is denied.
 */
export function canRead(group: string): boolean {
	const p = _info.info?.privileges;
	if (!p) return true;
	const mode = p[group];
	return mode === 'ro' || mode === 'rw';
}

/** Loads /info once per session; concurrent callers share one request. */
let inflight: Promise<Info> | null = null;
export async function loadInfo(force = false): Promise<Info> {
	if (_info.info && !force) return _info.info;
	if (inflight) return inflight;
	_info.loading = true;
	_info.error = null;
	inflight = (async () => {
		try {
			const result = await apiFetch<Info>('GET', '/info');
			_info.info = result;
			return result;
		} catch (e) {
			_info.error = e instanceof Error ? e.message : String(e);
			throw e;
		} finally {
			_info.loading = false;
			inflight = null;
		}
	})();
	return inflight;
}

export function resetInfo(): void {
	_info.info = null;
	_info.error = null;
	_info.loading = false;
}

// The capability set belongs to the active endpoint; switching deployments
// (login screen picker) must not keep the previous one's /info.
onEndpointChange(() => resetInfo());
