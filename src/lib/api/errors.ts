// Shared API error type + JSON body parsing.
import type { ErrorResponse } from './types';

/**
 * Error thrown by apiFetch for any non-2xx response that carries an
 * ErrorResponse body ({error, error_description}).
 */
export class ApiError extends Error {
	readonly status: number;
	readonly code: string;
	readonly description?: string;
	readonly body: unknown;

	constructor(status: number, body: unknown) {
		const parsed = isErrorResponse(body) ? body : null;
		const code = parsed?.error ?? 'unknown';
		const description = parsed?.error_description;
		super(description || code || `HTTP ${status}`);
		this.name = 'ApiError';
		this.status = status;
		this.code = code;
		this.description = description;
		this.body = body;
	}
}

export function isErrorResponse(v: unknown): v is ErrorResponse {
	return typeof v === 'object' && v !== null && typeof (v as ErrorResponse).error === 'string';
}

/** Parses a fetch Response into an ApiError (non-2xx) or returns null. */
export async function toApiError(res: Response): Promise<ApiError | null> {
	if (res.ok) return null;
	let body: unknown = null;
	try {
		body = await res.json();
	} catch {
		body = await res.text().catch(() => null);
	}
	return new ApiError(res.status, body);
}

// 401 handling is owned by the layout; apiFetch calls this when set.
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
	unauthorizedHandler = fn;
}
export function fireUnauthorized(): void {
	unauthorizedHandler?.();
}
