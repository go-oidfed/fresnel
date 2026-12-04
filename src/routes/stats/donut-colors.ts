// Slice colors for the stats donuts, driven by theme variables so they follow
// the reader's theme. Index-aligned with the top-list rows, which reuse the
// same color as a row dot.
export const DONUT_COLORS = [
	'var(--accent)',
	'var(--success)',
	'var(--warning)',
	'var(--error)',
	'var(--muted)',
	'color-mix(in srgb, var(--accent) 55%, var(--muted))',
	'color-mix(in srgb, var(--success) 55%, var(--muted))',
	'color-mix(in srgb, var(--warning) 55%, var(--muted))',
	'color-mix(in srgb, var(--error) 55%, var(--muted))',
	'var(--fg)'
];

export const donutColor = (i: number): string => DONUT_COLORS[i % DONUT_COLORS.length];
