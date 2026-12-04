// The Feature -> UI-surface map. Single point defining conditional UI: nav
// entries, subordinate-detail tabs and per-page controls are all keyed off the
// Feature enum values reported by GET /info. Unsupported features are hidden
// entirely (no nav entry, no route content).
import type { Feature } from './api/types';

/** Human label for every feature the API can report (spec order). */
export const FEATURE_LABELS: Record<Feature, string> = {
	conditional_status: 'Conditional status (compare-and-swap)',
	audit_log: 'Audit log',
	authority_hints: 'Authority hints',
	entity_configuration: 'Entity configuration',
	published_trust_marks: 'Published trust marks',
	keys: 'API-managed keys',
	kms: 'KMS management',
	kms_rotation: 'KMS rotation',
	federation_endpoints: 'Federation endpoints',
	subordinates: 'Subordinates',
	subordinate_config: 'Subordinate configuration',
	subordinate_status: 'Subordinate status',
	subordinate_jwks: 'Subordinate JWKS',
	subordinate_metadata: 'Subordinate metadata',
	subordinate_metadata_entity_type: 'Subordinate metadata (per entity type)',
	subordinate_metadata_policy: 'Subordinate metadata policy',
	subordinate_metadata_policy_entity_type: 'Subordinate metadata policy (per entity type)',
	subordinate_constraints: 'Subordinate constraints',
	subordinate_statement: 'Subordinate statement',
	general_metadata_policy: 'General metadata policy',
	general_metadata_policy_entity_type: 'General metadata policy (per entity type)',
	general_constraints: 'General constraints',
	metadata_policy_crit: 'Critical metadata policy operators',
	enroll_check: 'Enroll check',
	trust_anchors: 'Trust anchors',
	trust_mark_types: 'Trust mark types',
	trust_mark_issuers: 'Trust mark issuers',
	trust_mark_owners: 'Trust mark owners',
	trust_mark_issuance: 'Trust mark issuance specs',
	trust_mark_subjects: 'Trust mark subjects',
	trust_mark_instances: 'Trust mark instances',
	eligibility_check: 'Eligibility checking',
	users: 'User management',
	stats: 'Statistics',
	'auth:basic': 'Auth — HTTP Basic',
	'auth:session_tokens': 'Auth — session tokens',
	'auth:service_tokens': 'Auth — service tokens',
	'auth:actor_overwrite': 'Auth — actor override (X-Actor)',
	'auth:privileges': 'Auth — per-feature privileges'
};

export interface NavEntry {
	href: string;
	label: string;
	feature: Feature | null; // null = always shown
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
			{ href: '/stats', label: 'Stats', feature: 'stats' }
		]
	},
	{
		title: 'Entities',
		items: [
			{ href: '/entity-config', label: 'Entity Config', feature: 'entity_configuration' },
			{ href: '/entity-config/trust-marks', label: 'Entity Config · Trust Marks', feature: 'published_trust_marks' },
			{ href: '/authorities', label: 'Authorities', feature: 'authority_hints' },
			{ href: '/keys', label: 'Keys · KMS', feature: 'keys' },
			{ href: '/federation-endpoints', label: 'Federation Endpoints', feature: 'federation_endpoints' },
			{ href: '/auditlog', label: 'Audit Log', feature: 'audit_log' }
		]
	},
	{
		title: 'Subordinates',
		items: [
			{ href: '/subordinates', label: 'Subordinates', feature: 'subordinates' },
			{ href: '/subordinates/config', label: 'Subordinate Config', feature: 'subordinate_config' }
		]
	},
	{
		title: 'Policies',
		items: [
			{ href: '/policies/general-metadata-policy', label: 'Metadata Policy', feature: 'general_metadata_policy' },
			{ href: '/policies/general-constraints', label: 'Constraints', feature: 'general_constraints' },
			{ href: '/policies/crit-operators', label: 'Critical Operators', feature: 'metadata_policy_crit' }
		]
	},
	{
		title: 'Federation',
		items: [
			{ href: '/trust-anchors', label: 'Trust Anchors', feature: 'trust_anchors' },
			{ href: '/trust-marks/types', label: 'Trust Marks · Types', feature: 'trust_mark_types' },
			{ href: '/trust-marks/issuers', label: 'Trust Marks · Issuers', feature: 'trust_mark_issuers' },
			{ href: '/trust-marks/owners', label: 'Trust Marks · Owners', feature: 'trust_mark_owners' },
			{ href: '/trust-marks/issuance-spec', label: 'Trust Marks · Issuance', feature: 'trust_mark_issuance' },
			{ href: '/trust-marks/instances', label: 'Trust Marks · Instances', feature: 'trust_mark_instances' }
		]
	},
	{
		title: 'Admin',
		items: [
			{ href: '/users', label: 'Users', feature: 'users' },
			{ href: '/tokens', label: 'Tokens', feature: 'auth:service_tokens' }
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
