<script lang="ts">
	import { prefs, setEditorMode, type EditorMode } from '#lib/preferences.svelte.ts';

	let mode = $state<EditorMode>(prefs().editorMode);
	function choose(m: EditorMode): void {
		mode = m;
		setEditorMode(m);
	}
</script>

<div class="page">
	<div class="page-header">
		<h1>Preferences</h1>
		<p class="muted page-desc">Frontend-only settings, persisted in your browser (localStorage).</p>
	</div>

	<div class="card">
		<div class="head">
			<h2>Default editor mode</h2>
		</div>
		<p class="field">
			Choose whether JSON editors open in the <strong>guided form</strong> or as <strong>raw JSON</strong> by default.
			You can still switch per editor (Form / Raw JSON); this only sets the default everywhere.
		</p>
		<div class="seg" role="group" aria-label="Default editor mode">
			<button type="button" class="seg-btn" class:active={mode === 'form'} onclick={() => choose('form')}>Guided form</button>
			<button type="button" class="seg-btn" class:active={mode === 'raw'} onclick={() => choose('raw')}>Raw JSON</button>
		</div>
		<p class="muted note">Currently: <code>{mode === 'form' ? 'guided form' : 'raw JSON'}</code></p>
	</div>
</div>

<style>
	.seg {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		overflow: hidden;
	}
	.seg-btn {
		border: none;
		background: transparent;
		color: var(--fg);
		font-size: 13px;
		padding: 8px 16px;
		cursor: pointer;
	}
	.seg-btn.active {
		background: var(--accent);
		color: var(--bg);
		font-weight: 600;
	}
	.note {
		font-size: 12.5px;
		margin-top: var(--sp-3);
	}
</style>
