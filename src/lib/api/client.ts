// Transport layer: apiFetch builds URLs, attaches auth, parses errors.
import { config } from '#lib/config.svelte.ts';
import { ApiError, fireUnauthorized, toApiError } from './errors';
import type { ErrorResponse } from './types';
import { authHeaders } from './auth.svelte';

export type QueryValue = string | number | boolean | undefined | null | readonly string[];
export type Query = Record<string, QueryValue>;

export interface FetchOptions {
	query?: Query;
	body?: unknown;
	/** Text sent in the X-Audit-Message header (accepted by all mutating requests). */
	auditMessage?: string;
	/** Content-Type override; defaults to application/json when a body is set. */
	contentType?: string;
	/** When true, do not attach the stored auth header. */
	noAuth?: boolean;
	/** When true, do not trigger the global 401 redirect (login-page probes). */
	suppress401Redirect?: boolean;
}

function buildUrl(path: string, query?: Query): string {
	const url = config().value.endpoint.apiBase + path;
	if (!query) return url;
	const params = new URLSearchParams();
	for (const [k, v] of Object.entries(query)) {
		if (v === undefined || v === null || v === '') continue;
		if (Array.isArray(v)) {
			for (const item of v) {
				if (item !== undefined && item !== null && item !== '') params.append(k, String(item));
			}
			continue;
		}
		params.set(k, String(v));
	}
	const qs = params.toString();
	return qs ? `${url}?${qs}` : url;
}

/**
 * Calls the admin API. Throws ApiError on non-2xx (parsed from the
 * ErrorResponse body). Returns the parsed JSON body on success; for 204
 * returns undefined.
 */
export async function apiFetch<T>(method: string, path: string, opts: FetchOptions = {}): Promise<T> {
	const headers: Record<string, string> = {};
	if (!opts.noAuth) Object.assign(headers, authHeaders());
	if (opts.body !== undefined) {
		if (opts.contentType) {
			headers['Content-Type'] = opts.contentType;
		} else {
			headers['Content-Type'] = 'application/json';
		}
	}
	if (opts.auditMessage) headers['X-Audit-Message'] = opts.auditMessage;

	let res: Response;
	try {
		res = await fetch(buildUrl(path, opts.query), {
			method,
			headers,
			body: opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)
		});
	} catch (e) {
		throw new ApiError(0, { error: 'network_error', error_description: String(e) });
	}

	const err = await toApiError(res);
	if (err) {
		if (err.status === 401 && !opts.suppress401Redirect) fireUnauthorized();
		throw err;
	}
	if (res.status === 204) return undefined as T;
	return (await res.json()) as T;
}

export function errorResponse(e: unknown): ErrorResponse | null {
	return e instanceof ApiError ? { error: e.code, error_description: e.description } : null;
}
