// Type aliases for the Federation Admin API.
// Almost everything is generated from admin-spec/lighthouse-openapi.yaml
// (see schema.d.ts, produced by `npm run generate:types`); only the two
// read models the spec leaves schemaless (trust anchors, federation
// endpoints) and the instances page wrapper are declared by hand below.
import type { components } from './schema';

type S = components['schemas'];

export type Info = S['Info'];
export type Feature = S['Feature'];
export type FeatureState = S['FeatureState'];
export type ErrorResponse = S['ErrorResponse'];
export type InternalID = S['InternalID'];
export type Pagination = S['Pagination'];
export type AuditLog = S['AuditLog'];
export type AuditLogEntry = S['AuditLogEntry'];
export type AuthorityHint = S['AuthorityHint'];
export type Jwk = S['Jwk'];
export type Jwks = S['Jwks'];
export type Metadata = S['Metadata'];
export type MetadataPolicy = S['MetadataPolicy'];
export type Constraints = S['Constraints'];
export type Subordinate = S['Subordinate'];
export type SubordinateDetails = S['SubordinateDetails'];
export type AddSubordinate = S['AddSubordinate'];
export type PublicKeyEntry = S['PublicKeyEntry'];
export type KMSInfo = S['KMSInfo'];
export type KMSRotationOptions = S['KMSRotationOptions'];
export type SignatureAlgorithm = S['SignatureAlgorithm'];
export type EnrollCheckResult = S['EnrollCheckResult'];
export type TrustMark = S['TrustMark'];
export type TrustMarkType = S['TrustMarkType'];
export type TrustMarkIssuer = S['TrustMarkIssuer'];
export type TrustMarkOwner = S['TrustMarkOwner'];
export type TrustMarkSpec = S['TrustMarkSpec'];
export type TrustMarkSubject = S['TrustMarkSubject'];
export type TrustMarkInstance = S['TrustMarkInstance'];
export type EligibilityConfig = S['EligibilityConfig'];
export type EntityConfigurationConfig = S['EntityConfigurationConfig'];
export type SubordinateConfig = S['SubordinateConfig'];
export type MetadataPolicyOperatorName = S['MetadataPolicyOperatorName'];
export type EntityTypedMetadataPolicy = S['EntityTypedMetadataPolicy'];
export type EntityCheckerConfig = S['EntityCheckerConfig'];
export type User = S['User'];
export type CreateUserRequest = S['CreateUserRequest'];
export type UpdateUserRequest = S['UpdateUserRequest'];
export type StatsSummary = S['StatsSummary'];
export type StatsTopEntry = S['StatsTopEntry'];
export type StatsTimeSeriesPoint = S['StatsTimeSeriesPoint'];
export type StatsLatency = S['StatsLatency'];
export type StatsDaily = S['StatsDaily'];
export type StatsRetention = S['StatsRetention'];

/** The caller's effective access per privilege route-group (ro | rw). */
export type Privileges = Record<string, 'ro' | 'rw'>;

export const ENDPOINT_TYPES = [
	'fetch',
	'list',
	'resolve',
	'trust_mark',
	'trust_mark_status',
	'trust_mark_listing',
	'historical_keys',
	'enroll',
	'enroll_request',
	'trust_mark_request',
	'entity_collection',
	'jwks_update_trigger',
	'jwks_update'
] as const;
export type EndpointType = (typeof ENDPOINT_TYPES)[number];

export const ENTITY_STATUSES = ['active', 'blocked', 'pending', 'inactive'] as const;
export type EntityStatus = (typeof ENTITY_STATUSES)[number];

export const INSTANCE_STATES = ['active', 'revoked', 'expired'] as const;

export const AUTH_METHODS = ['basic', 'none', 'system'] as const;

export const OUTCOMES = ['success', 'error'] as const;

export const SIGNATURE_ALGORITHMS = [
	'ES512',
	'ES256',
	'ES384',
	'ES256K',
	'EdDSA',
	'Ed25519',
	'Ed448',
	'PS512',
	'PS256',
	'PS384',
	'RS512',
	'RS384',
	'RS256',
	'ML-DSA-44',
	'ML-DSA-65',
	'ML-DSA-87',
	'ML-DSA-44-ES256',
	'ML-DSA-65-ES256',
	'ML-DSA-87-ES384',
	'ML-DSA-44-Ed25519',
	'ML-DSA-65-Ed25519',
	'ML-DSA-87-Ed448'
] as const;

/** Read model of a trust anchor (the spec defines request schemas only). */
export interface TrustAnchor {
	id: InternalID;
	entity_id: string;
	jwks?: Jwks;
	enable_jwks_update?: boolean;
	key_poll_interval?: number;
}

/** Read model of a federation endpoint (the spec defines request schemas only). */
export interface FederationEndpoint {
	type: EndpointType;
	path?: string | null;
	url?: string | null;
	auth_enabled?: boolean;
	config?: string;
	auth_trust_anchors?: string[];
}

/** Envelope of GET /trust-marks/instances. */
export interface TrustMarkInstancesPage {
	instances: TrustMarkInstance[];
	pagination: Pagination;
}

/** A managed admin token (the token endpoints are inline in the spec). */
export interface AdminToken {
	id: number;
	kind: 'service' | 'session';
	name: string;
	actor: string;
	allow_actor_override: boolean;
	owner_username: string;
	privileges: string;
	created_at: string;
	expires_at: string | null;
	revoked_at: string | null;
}

/** Envelope of GET /tokens (paginated list). */
export interface TokenListPage {
	items: AdminToken[];
	pagination: Pagination;
}

/** Body of POST /tokens (create a service token). */
export interface CreateTokenRequest {
	name: string;
	actor?: string;
	allow_actor_override?: boolean;
	/** Serialized privilege list "name[:ro|rw],..."; empty = full admin. */
	privileges?: string;
	/** RFC3339 expiry; omitted = unlimited. */
	expires_at?: string;
}

/** Response of POST /tokens; the raw token value is shown only here. */
export interface CreateTokenResult {
	access_token: string;
	token_type: string;
	id: number;
	name: string;
	actor: string;
	allow_actor_override: boolean;
	privileges: string;
	created_at: string;
	expires_at: string | null;
}
