<script lang="ts">
	// KMS rotation options editor + rotate-now action. Rendered inline on /keys
	// and standalone on /keys/rotation; parent gates it on `kms_rotation`.
	import { apiFetch } from '$lib/api/client';
	import { ApiError } from '$lib/api/errors';
	import ApiErrorBanner from './ApiErrorBanner.svelte';
	import JsonDocEditor from './JsonDocEditor.svelte';
	import type { KMSRotationOptions } from '$lib/api/types';

	let rotateBusy = $state(false);
	let rotateMsg = $state<string | null>(null);
	let rotateError = $state<ApiError | null>(null);
	let revokeOld = $state(false);

	async function loadOptions(): Promise<KMSRotationOptions> {
		return apiFetch<KMSRotationOptions>('GET', '/kms/rotation');
	}
	async function saveOptions(method: 'PUT' | 'PATCH', doc: unknown): Promise<KMSRotationOptions> {
		return apiFetch<KMSRotationOptions>(method, '/kms/rotation', { body: doc });
	}

	async function rotate(): Promise<void> {
		rotateBusy = true;
		rotateError = null;
		rotateMsg = null;
		try {
			await apiFetch<void>('POST', '/kms/rotate', {
				query: { revoke: revokeOld || undefined }
			});
			rotateMsg = 'Rotation triggered (202).';
		} catch (e) {
			rotateError = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			rotateBusy = false;
		}
	}
</script>

<div class="card">
	<div class="head">
		<h2>KMS Rotation</h2>
		{#if rotateMsg}<span class="ok">{rotateMsg}</span>{/if}
		{#if rotateError}<ApiErrorBanner error={rotateError} onDismiss={() => (rotateError = null)} />{/if}
	</div>
	<div class="row">
		<label class="revoke">
			<input class="checkbox" type="checkbox" bind:checked={revokeOld} />
			Revoke old key instead of expiring (<code>revoke=true</code>)
		</label>
		<button class="btn btn-danger btn-sm" onclick={rotate} disabled={rotateBusy}>
			{#if rotateBusy}<span class="spinner"></span>{/if}
			⟳ Rotate now (POST /kms/rotate)
		</button>
	</div>
	<div class="pad">
		<JsonDocEditor title="Rotation options" noun="rotation options" load={loadOptions} save={saveOptions} />
	</div>
</div>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		flex-wrap: wrap;
	}
	.ok {
		color: var(--success);
		font-size: 12.5px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		flex-wrap: wrap;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--r-sm);
		padding: var(--sp-3);
		margin-bottom: var(--sp-4);
	}
	.revoke {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
	.pad {
		margin-top: var(--sp-3);
	}
</style>
