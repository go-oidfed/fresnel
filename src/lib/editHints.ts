// Context-aware editor suggestions (guided-form keyHints + raw-JSON autocomplete),
// sharing the entity metadata schema so metadata / metadata-policy / subordinate-config
// editors offer the same hints as the entity-configuration editor.
import { METADATA_SCHEMA, METADATA_TYPES } from './metadata-schema';
import type { FieldType } from './metadata-schema';

// ---- Metadata policy operators (mirrors go-oidfed lib/policyoperators.go) ----
// OperatorOrder: value, add, default, one_of, subset_of, superset_of, except, essential.
export const META_POLICY_OPERATORS = ['value', 'add', 'default', 'one_of', 'subset_of', 'superset_of', 'except', 'essential'] as const;

function opType(op: string): FieldType {
	if (op === 'essential') return 'boolean';
	if (op === 'value' || op === 'default') return 'string';
	return 'array'; // add, one_of, subset_of, superset_of, except
}

// Common claim names: union of all declared entity-metadata fields plus a few
// common dynamic-client / provider claims, sorted for stable hints.
const EXTRA_CLAIMS = [
	'scope', 'grant_types', 'response_types', 'response_modes', 'redirect_uris',
	'post_logout_redirect_uris', 'request_uris', 'application_type', 'client_name',
	'client_uri', 'logo_uri', 'tos_uri', 'policy_uri', 'jwks_uri', 'jwks',
	'issuer', 'authorization_endpoint', 'token_endpoint', 'userinfo_endpoint',
	'end_session_endpoint', 'subject_types_supported', 'id_token_signed_response_alg',
	'userinfo_signed_response_alg', 'token_endpoint_auth_method', 'contacts'
];
export const CLAIM_NAMES = Array.from(
	new Set([...Object.values(METADATA_SCHEMA).flatMap((s) => Object.keys(s)), ...EXTRA_CLAIMS])
).sort();

// ---- Metadata (entity-type keyed) ------------------------------------------
// Handles both a plain metadata doc (root = entity types, as in the subordinate
// metadata tab) and one nested under `metadata.` (as in the entity config).

export function metadataKeyHints(path: string): string[] {
	if (path === 'metadata' || !path) return [...METADATA_TYPES];
	const p = path.replace(/^metadata\./, '');
	if (p.split('.').length === 1 && METADATA_SCHEMA[p]) return Object.keys(METADATA_SCHEMA[p]);
	return [];
}
export function metadataDefaultValueType(path: string, key: string): FieldType {
	if (path === 'metadata' || !path) return 'object';
	const p = path.replace(/^metadata\./, '');
	const parts = p.split('.');
	const f = parts.length === 1 ? METADATA_SCHEMA[parts[0]]?.[key] : undefined;
	return f ? f.t : 'string';
}
export function metadataArrayItemType(path: string): FieldType {
	const p = path.replace(/^metadata\./, '');
	const parts = p.split('.');
	if (parts.length >= 2) {
		const f = METADATA_SCHEMA[parts[0]]?.[parts[1]];
		if (f?.t === 'array') return f.items?.t === 'string' ? 'string' : 'object';
	}
	return 'object';
}

// ---- Metadata policy: flat (claim -> operators) ----------------------------
// Shape: { claim: { operator: value } }. Used by the subordinate metadata-policy
// tab and the entity-typed policy editors; an optional `metadata_policy.` prefix
// (subordinate-config) is stripped before walking.

export function policySuggestions(): string[] {
	return [...CLAIM_NAMES, ...META_POLICY_OPERATORS];
}
export function policyKeyHints(path: string): string[] {
	const parts = (path.replace(/^metadata_policy\./, '')).split('.').filter(Boolean);
	if (parts.length === 0) return [...CLAIM_NAMES];
	if (parts.length === 1) return [...META_POLICY_OPERATORS];
	return [];
}
export function policyDefaultValueType(path: string, key: string): FieldType {
	const parts = (path.replace(/^metadata_policy\./, '')).split('.').filter(Boolean);
	if (parts.length === 0) return 'object';      // claim key -> policy entry object
	if (parts.length === 1) return opType(key);   // operator key under a claim
	return 'string';
}
export function policyArrayItemType(_path: string): FieldType {
	// Operator value arrays hold plain values (strings).
	return 'string';
}

// ---- Metadata policy: entity-type keyed (general policy page) --------------
// Shape: { entityType: { claim: { operator: value } } }.

export function entityTypedPolicySuggestions(): string[] {
	return [...METADATA_TYPES, ...CLAIM_NAMES, ...META_POLICY_OPERATORS];
}
export function entityTypedPolicyKeyHints(path: string): string[] {
	const parts = (path.replace(/^metadata_policy\./, '')).split('.').filter(Boolean);
	if (parts.length === 0) return [...METADATA_TYPES];
	if (parts.length === 1) return [...CLAIM_NAMES];
	if (parts.length === 2) return [...META_POLICY_OPERATORS];
	return [];
}
export function entityTypedPolicyDefaultValueType(path: string, key: string): FieldType {
	const parts = (path.replace(/^metadata_policy\./, '')).split('.').filter(Boolean);
	if (parts.length <= 1) return 'object';       // entity-type key or claim key -> object
	if (parts.length === 2) return opType(key);   // operator under entityType.claim
	return 'string';
}
export const entityTypedPolicyArrayItemType = policyArrayItemType;

// ---- Subordinate configuration (general subordinate config) ----------------
export const SUBORDINATE_CONFIG_KEYS = ['lifetime', 'additional_claims', 'crit', 'constraints', 'metadata_policy'];
const CONSTRAINT_FIELDS = ['max_path_length', 'allowed_entity_types', 'naming_constraints'];

export function subordinateConfigSuggestions(): string[] {
	return [...SUBORDINATE_CONFIG_KEYS, ...entityTypedPolicySuggestions()];
}
export function subordinateConfigKeyHints(path: string): string[] {
	if (!path) return [...SUBORDINATE_CONFIG_KEYS];
	if (path === 'constraints') return [...CONSTRAINT_FIELDS];
	if (path === 'constraints.naming_constraints') return ['permitted', 'excluded'];
	if (path.startsWith('metadata_policy')) return entityTypedPolicyKeyHints(path);
	return [];
}
export function subordinateConfigDefaultValueType(path: string, key: string): FieldType {
	if (!path) {
		if (key === 'lifetime' || key === 'max_path_length') return 'number';
		if (key === 'crit') return 'array';
		return 'object';
	}
	if (path === 'constraints') {
		if (key === 'max_path_length') return 'number';
		if (key === 'allowed_entity_types') return 'array';
		return 'object';
	}
	if (path.startsWith('metadata_policy')) return entityTypedPolicyDefaultValueType(path, key);
	return 'string';
}
export function subordinateConfigArrayItemType(path: string): FieldType {
	if (
		path === 'crit' ||
		path === 'constraints.allowed_entity_types' ||
		path === 'constraints.naming_constraints.permitted' ||
		path === 'constraints.naming_constraints.excluded'
	) {
		return 'string';
	}
	if (path.startsWith('metadata_policy')) return entityTypedPolicyArrayItemType(path);
	return 'object';
}
