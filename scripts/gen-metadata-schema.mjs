// Regenerates src/lib/metadata-schema.ts from the go-oidfed library's
// lib/metadata_input.go (the canonical entity metadata struct definitions).
// Run from admin-ui/:  node scripts/gen-metadata-schema.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const goFile = join(root, 'lib', 'metadata_input.go');
const outFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'metadata-schema.ts');

const src = readFileSync(goFile, 'utf8');

// Extract each `type Name struct { ... }` block.
const structs = new Map();
const re = /type\s+(\w+)\s+struct\s*\{([\s\S]*?)\n\}/g;
let m;
while ((m = re.exec(src))) {
	structs.set(m[1], m[2]);
}

/** Go type -> { t, items? } */
function goType(go) {
	if (go === 'string') return { t: 'string' };
	if (go === '[]string') return { t: 'array', items: { t: 'string' } };
	if (go === 'int64' || go === 'int') return { t: 'number' };
	if (go === 'bool') return { t: 'boolean' };
	if (go === '*jwx.JWKS') return { t: 'object' };
	// maps / unknown struct pointers → generic object
	return { t: 'object' };
}

/** Parse one struct's fields into { jsonKey -> FieldSchema } (skipping json:"-"). */
function parseStruct(body, common) {
	const out = {};
	if (common) Object.assign(out, common);
	const fr = /^\t(\w+)\s+([\w.\[\]\*]+)\s+`json:"([^",]+)(,[^"]*)?"`/gm;
	let f;
	while ((f = fr.exec(body))) {
		if (f[3] === '-') continue;
		out[f[3]] = goType(f[2]);
	}
	return out;
}

const common = parseStruct(structs.get('commonMetadata') ?? '', null);

// Entity key -> (struct name, common-merged)
const entities = [
	['federation_entity', 'federationEntityMetadata'],
	['openid_provider', 'openIDProviderMetadata'],
	['openid_relying_party', 'openIDRelyingPartyMetadata'],
	['oauth_client', 'openIDRelyingPartyMetadata'], // type alias
	['oauth_authorization_server', 'openIDProviderMetadata'], // type alias
	['oauth_resource', 'oAuthProtectedResourceMetadata']
];

const lines = [];
lines.push('// AUTO-GENERATED from ../../lib/metadata_input.go by scripts/gen-metadata-schema.mjs.');
lines.push('// Entity metadata field types mirror the go-oidfed library definitions');
lines.push('// (OpenIDRelyingPartyMetadata, OpenIDProviderMetadata,');
lines.push('// OAuthProtectedResourceMetadata, FederationEntityMetadata). Do not edit by hand;');
lines.push('// regenerate with:  node scripts/gen-metadata-schema.mjs');
lines.push('');
lines.push("export type FieldType = 'string' | 'number' | 'boolean' | 'array' | 'object';");
lines.push('');
lines.push('export interface FieldSchema {');
lines.push('\tt: FieldType;');
lines.push('\titems?: FieldSchema;');
lines.push('}');
lines.push('');
lines.push("export const METADATA_TYPES = [");
lines.push('\t' + entities.map(([k]) => `'${k}'`).join(',\n\t'));
lines.push('] as const;');
lines.push('');
lines.push('export const METADATA_SCHEMA: Record<string, Record<string, FieldSchema>> = {');
for (const [key, structName] of entities) {
	const fields = parseStruct(structs.get(structName) ?? '', common);
	const entries = Object.entries(fields).map(([k, v]) => {
		const item = v.items ? `, items: ${JSON.stringify(v.items)}` : '';
		return `\t\t'${k}': { t: '${v.t}'${item} }`;
	});
	lines.push(`\t'${key}': {`);
	lines.push(entries.join(',\n'));
	lines.push('\t},');
}
lines.push('};');
lines.push('');

writeFileSync(outFile, lines.join('\n'));
console.log(`wrote ${outFile} (${new Blob([lines.join('\n')]).size} bytes)`);
