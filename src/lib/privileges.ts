// The privilege route-groups the admin API actually gates (mirrors the v2
// backend: lighthouse/api/adminapi/privileges.go privilegeGroups, in order).
// These are the only grants the backend honors — features that are not a route
// group (e.g. conditional_status, general_metadata_policy) are NOT selectable
// as privileges, since selecting them would limit a user to a grant the API
// ignores. Read-only groups (auditlog, stats) have no write endpoint, so they
// only accept `ro`.
export interface PrivilegeGroupDef {
	name: string;
	label: string;
	/** Read-only route group: only `ro` is meaningful (no write endpoints). */
	readOnly?: boolean;
}

export const PRIVILEGE_GROUPS: PrivilegeGroupDef[] = [
	{ name: 'users', label: 'User management' },
	{ name: 'entity_configuration', label: 'Entity configuration' },
	{ name: 'authority_hints', label: 'Authorities' },
	{ name: 'keys', label: 'API-managed keys' },
	{ name: 'kms', label: 'KMS management' },
	{ name: 'subordinates', label: 'Subordinates' },
	{ name: 'enroll_check', label: 'Enroll check' },
	{ name: 'trust_marks', label: 'Trust marks' },
	{ name: 'trust_anchors', label: 'Trust anchors' },
	{ name: 'federation_endpoints', label: 'Federation endpoints' },
	{ name: 'auditlog', label: 'Audit log', readOnly: true },
	{ name: 'tokens', label: 'Tokens' },
	{ name: 'stats', label: 'Statistics', readOnly: true }
];

/** Group names only, for RecordForm select/checkbox options. */
export const PRIVILEGE_OPTIONS: string[] = PRIVILEGE_GROUPS.map((g) => g.name);

/** Whether a privilege group is read-only (no `rw` mode). */
export function privilegeReadOnly(group: string): boolean {
	return !!PRIVILEGE_GROUPS.find((g) => g.name === group)?.readOnly;
}

/** Human label for a privilege group (falls back to the raw name). */
export function privilegeLabel(group: string): string {
	return PRIVILEGE_GROUPS.find((g) => g.name === group)?.label ?? group;
}

// Route-path prefix → privilege group. More specific prefixes first; a route
// not listed here is ungated (feature-gated only).
const PATH_GROUPS: [string, string][] = [
	['/trust-marks', 'trust_marks'],
	['/federation-endpoints', 'federation_endpoints'],
	['/trust-anchors', 'trust_anchors'],
	['/entity-config', 'entity_configuration'],
	['/authorities', 'authority_hints'],
	['/keys', 'keys'],
	['/subordinates', 'subordinates'],
	['/policies', 'subordinates'],
	['/auditlog', 'auditlog'],
	['/tokens', 'tokens'],
	['/users', 'users'],
	['/stats', 'stats']
];

/** Privilege group guarding a route path, or null when ungated. */
export function pathPrivilegeGroup(pathname: string): string | null {
	for (const [prefix, group] of PATH_GROUPS) {
		if (pathname === prefix || pathname.startsWith(prefix + '/')) return group;
	}
	return null;
}
