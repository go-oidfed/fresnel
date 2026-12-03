// Runtime configuration, settable via VITE_ env vars (see .env.example).
// All values have safe defaults for a local lighthouse instance.

const base = (import.meta.env.VITE_ADMIN_API_BASE ?? 'http://localhost:8765/api/admin/v2').replace(/\/+$/, '');

export const ADMIN_API_BASE = base;

/** Header used for token auth. */
export const AUTH_TOKEN_HEADER = import.meta.env.VITE_AUTH_TOKEN_HEADER ?? 'Authorization';

/** Prefix prepended before the token on the auth header (empty = raw token). */
export const AUTH_TOKEN_PREFIX = import.meta.env.VITE_AUTH_TOKEN_PREFIX ?? 'Bearer';
