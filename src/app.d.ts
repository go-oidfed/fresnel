/// <reference types="vite/client" />

// Expose the feature type used across the app.
import type { Feature } from '#lib/api/types.ts';

declare global {
	namespace App {
		// Empty interface; SvelteKit default.
		interface PageData {}
	}
}

export type { Feature };
