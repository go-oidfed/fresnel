// Helpers for JWK time claims (iat / nbf / exp, Unix seconds).

export type KeyValidity = 'expired' | 'active' | 'not_yet_valid';

export const KEY_VALIDITY_LABEL: Record<KeyValidity, string> = {
	expired: 'expired',
	active: 'active',
	not_yet_valid: 'not yet valid'
};

/** Format a Unix-seconds timestamp as "YYYY-MM-DD HH:MM:SS" (UTC), or —. */
export function fmtTs(v: number | null | undefined): string {
	if (v === null || v === undefined) return '—';
	return new Date(v * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

/** Derive a key's validity from exp/nbf relative to now. */
export function keyStatus(
	exp: number | null | undefined,
	nbf: number | null | undefined,
	nowSec: number = Math.floor(Date.now() / 1000)
): KeyValidity {
	if (typeof exp === 'number' && exp < nowSec) return 'expired';
	if (typeof nbf === 'number' && nbf > nowSec) return 'not_yet_valid';
	return 'active';
}
