// The Feature -> UI-surface map. Single point defining conditional UI: nav
// entries, subordinate-detail tabs and per-page controls are all keyed off the
// Feature enum values reported by GET /info. Unsupported features are hidden
// entirely (no nav entry, no route content).
import type { Feature } from './api/types';

/** Human label for every feature the API can report (spec order). */
export const FEATURE_LABELS: Record<Feature, string> = {
	conditional_status: 'Conditional Status (Compare-and-Swap)',
	audit_log: 'Audit Log',
	authority_hints: 'Authority Hints',
	entity_configuration: 'Entity Configuration',
	published_trust_marks: 'Published Trust Marks',
	keys: 'API-Managed Keys',
	kms: 'KMS Management',
	kms_rotation: 'KMS Rotation',
	federation_endpoints: 'Federation Endpoints',
	subordinates: 'Subordinates',
	subordinate_config: 'Subordinate Configuration',
	subordinate_status: 'Subordinate Status',
	subordinate_jwks: 'Subordinate JWKS',
	subordinate_metadata: 'Subordinate Metadata',
	subordinate_metadata_entity_type: 'Subordinate Metadata (Per Entity Type)',
	subordinate_metadata_policy: 'Subordinate Metadata Policy',
	subordinate_metadata_policy_entity_type: 'Subordinate Metadata Policy (Per Entity Type)',
	subordinate_constraints: 'Subordinate Constraints',
	subordinate_statement: 'Subordinate Statement',
	general_metadata_policy: 'General Metadata Policy',
	general_metadata_policy_entity_type: 'General Metadata Policy (Per Entity Type)',
	general_constraints: 'General Constraints',
	metadata_policy_crit: 'Critical Metadata Policy Operators',
	enroll_check: 'Enroll Check',
	trust_anchors: 'Trust Anchors',
	trust_mark_types: 'Trust Mark Types',
	trust_mark_issuers: 'Trust Mark Issuers',
	trust_mark_owners: 'Trust Mark Owners',
	trust_mark_issuance: 'Trust Mark Issuance Specs',
	trust_mark_subjects: 'Trust Mark Subjects',
	trust_mark_instances: 'Trust Mark Instances',
	eligibility_check: 'Eligibility Checking',
	users: 'User Management',
	stats: 'Statistics',
	'auth:basic': 'Auth — HTTP Basic',
	'auth:session_tokens': 'Auth — Session Tokens',
	'auth:service_tokens': 'Auth — Service Tokens',
	'auth:actor_overwrite': 'Auth — Actor Override (X-Actor)',
	'auth:privileges': 'Auth — Per-Feature Privileges'
};

export interface NavEntry {
	href?: string;
	label: string;
	feature: Feature | null; // null = always shown
	/** Privilege route-group this entry requires read access to (null = ungated). */
	group?: string | null;
	/** Visually indent the entry as a sub-item under the preceding entry. */
	indent?: boolean;
	/** Render as a non-clickable sub-header (no href), e.g. "Trust Marks". */
	header?: boolean;
}

export interface NavGroup {
	title: string;
	items: NavEntry[];
}

export const NAV: NavGroup[] = [
	{
		title: 'Overview',
		items: [
			{ href: '/', label: 'Dashboard', feature: null },
			{ href: '/about', label: 'Instance', feature: null },
			{ href: '/stats', label: 'Statistics', feature: 'stats', group: 'stats' }
		]
	},
	{
		title: 'Own Entity',
		items: [
			{ href: '/entity-config', label: 'Entity Config', feature: 'entity_configuration', group: 'entity_configuration' },
			{ href: '/entity-config/trust-marks', label: 'Trust Marks', feature: 'published_trust_marks', group: 'entity_configuration', indent: true },
			{ href: '/authorities', label: 'Authorities', feature: 'authority_hints', group: 'authority_hints' },
			{ href: '/keys', label: 'Keys · KMS', feature: 'keys', group: 'keys' },
			{ href: '/federation-endpoints', label: 'Federation Endpoints', feature: 'federation_endpoints', group: 'federation_endpoints' },
			{ href: '/trust-anchors', label: 'Trust Anchors', feature: 'trust_anchors', group: 'trust_anchors' }
		]
	},
	{
		title: 'Subordinates',
		items: [
			{ href: '/subordinates', label: 'Subordinates', feature: 'subordinates', group: 'subordinates' },
			{ href: '/subordinates/config', label: 'Subordinate Config', feature: 'subordinate_config', group: 'subordinates' }
		]
	},
	{
		title: 'Policies',
		items: [
			{ href: '/policies/general-metadata-policy', label: 'Metadata Policy', feature: 'general_metadata_policy', group: 'subordinates' },
			{ href: '/policies/general-constraints', label: 'Constraints', feature: 'general_constraints', group: 'subordinates' },
			{ href: '/policies/crit-operators', label: 'Critical Operators', feature: 'metadata_policy_crit', group: 'subordinates' }
		]
	},
	{
		title: 'Federation',
		items: [
			{ label: 'Trust Marks', feature: null, header: true },
			{ href: '/trust-marks/types', label: 'Types', feature: 'trust_mark_types', group: 'trust_marks', indent: true },
			{ href: '/trust-marks/issuers', label: 'Issuers', feature: 'trust_mark_issuers', group: 'trust_marks', indent: true },
			{ href: '/trust-marks/owners', label: 'Owners', feature: 'trust_mark_owners', group: 'trust_marks', indent: true }
		]
	},
	{
		title: 'Trust Mark Issuance',
		items: [
			{ href: '/trust-marks/issuance-spec', label: 'Trust Marks · Issuance', feature: 'trust_mark_issuance', group: 'trust_marks' },
			{ href: '/trust-marks/instances', label: 'Trust Marks · Instances', feature: 'trust_mark_instances', group: 'trust_marks' }
		]
	},
	{
		title: 'Admin',
		items: [
			{ href: '/users', label: 'Users', feature: 'users', group: 'users' },
			{ href: '/tokens', label: 'Tokens', feature: 'auth:service_tokens', group: 'tokens' },
			{ href: '/auditlog', label: 'Audit Log', feature: 'audit_log', group: 'auditlog' }
		]
	}
];

/**
 * Features that gate the subordinate detail tabs, in display order.
 * Each maps to the tab id used by /subordinates/[id].
 */
export const SUBORDINATE_TABS: { id: string; label: string; feature: Feature | null }[] = [
	{ id: 'details', label: 'Details', feature: 'subordinates' },
	{ id: 'status', label: 'Status', feature: 'subordinate_status' },
	{ id: 'jwks', label: 'JWKS', feature: 'subordinate_jwks' },
	{ id: 'metadata', label: 'Metadata', feature: 'subordinate_metadata' },
	{ id: 'metadata-policy', label: 'Metadata Policy', feature: 'subordinate_metadata_policy' },
	{ id: 'constraints', label: 'Constraints', feature: 'subordinate_constraints' },
	{ id: 'statement', label: 'Statement', feature: 'subordinate_statement' },
	{ id: 'enroll-check', label: 'Enroll Check', feature: 'enroll_check' }
];
