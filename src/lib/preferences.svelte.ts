// User preferences, persisted in localStorage (frontend-only, survives
// reloads). Read via prefs(); write via setEditorMode() etc.

export type EditorMode = 'form' | 'raw';

const KEY = 'fed-admin-preferences';

interface Preferences {
	/** Default editor mode (guided form vs raw JSON) across doc editors. */
	editorMode: EditorMode;
}

const DEFAULTS: Preferences = { editorMode: 'form' };

function load(): Preferences {
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return { ...DEFAULTS };
		const parsed = JSON.parse(raw) as Partial<Preferences>;
		return {
			editorMode: parsed.editorMode === 'raw' ? 'raw' : 'form'
		};
	} catch {
		return { ...DEFAULTS };
	}
}

const state = $state<Preferences>(load());

export function prefs(): Preferences {
	return state;
}

export function setEditorMode(m: EditorMode): void {
	state.editorMode = m;
	persist();
}

function persist(): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(state));
	} catch {
		// ignore quota/availability issues; preference stays session-only
	}
}
