// Human-readable labels for federation entity types.
// General rule: split on "_" and capitalize each word's first letter; a small
// set of well-known words keep their canonical casing (OpenID, …).

const SPECIAL: Record<string, string> = {
	openid: 'OpenID',
	id: 'ID'
};

export function entityTypeLabel(t: string): string {
	return t
		.split('_')
		.filter(Boolean)
		.map((w) => SPECIAL[w.toLowerCase()] ?? w.charAt(0).toUpperCase() + w.slice(1))
		.join(' ');
}
