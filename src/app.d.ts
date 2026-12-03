/// <reference types="vite/client" />

import type { Feature } from '$lib/api/types';

declare global {
	namespace App {
		// Empty interface; SvelteKit default.
		interface PageData {}
	}
}

// Expose VITE_ vars used at runtime with typed fallbacks.
declare module 'vite/client' {
	interface ImportMetaEnv {
		readonly VITE_ADMIN_API_BASE?: string;
		readonly VITE_AUTH_TOKEN_HEADER?: string;
		readonly VITE_AUTH_TOKEN_PREFIX?: string;
	}
}

export type { Feature };
