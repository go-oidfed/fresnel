// Regenerates src/lib/api/schema.d.ts from the admin API spec
// (admin-spec/lighthouse-openapi.yaml, a copy of the lighthouse repo's
// api/adminapi/openapi-v2.yaml).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../node_modules/.bin/openapi-typescript', import.meta.url));
const spec = fileURLToPath(new URL('../../admin-spec/lighthouse-openapi.yaml', import.meta.url));
const out = fileURLToPath(new URL('../src/lib/api/schema.d.ts', import.meta.url));

execFileSync(bin, [spec, '-o', out], { stdio: 'inherit' });
console.log(`wrote ${out}`);
