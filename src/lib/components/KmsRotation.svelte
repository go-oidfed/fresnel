<script lang="ts">
	// KMS rotation options editor + rotate-now action. Rendered inline on /keys
	// and standalone on /keys/rotation; parent gates it on `kms_rotation`.
	import { onMount } from 'svelte';
	import { apiFetch } from '#lib/api/client.ts';
	import { ApiError } from '#lib/api/errors.ts';
	import ApiErrorBanner from './ApiErrorBanner.svelte';
	import ConfirmAction from './ConfirmAction.svelte';
	import RecordForm from './RecordForm.svelte';
	import type { FieldConfig } from './RecordForm.svelte';
	import type { KMSRotationOptions } from '#lib/api/types.ts';

	let busy = $state(false);
	let msg = $state<string | null>(null);
	let error = $state<ApiError | null>(null);
	let options = $state<KMSRotationOptions | null>(null);
	/** Emergency rotation is two-step: inline confirm, then a red modal. */
	let emergencyStep = $state<'none' | 'modal'>('none');
	let reason = $state('');

	const OPTION_FIELDS: FieldConfig[] = [
		{ name: 'enabled', label: 'Automatic rotation enabled', type: 'boolean' },
		{
			name: 'interval',
			label: 'Rotation interval',
			type: 'duration',
			placeholder: 'e.g. 30d',
			helper: 'How often a new key is rotated in (duration, e.g. 30d, 4w, 2592000s).'
		},
		{
			name: 'overlap',
			label: 'Overlap',
			type: 'duration',
			placeholder: 'e.g. 7d',
			helper: 'Window (duration) where the old and new keys are both valid during rotation.'
		},
		{
			name: 'key_announcement_lead_time',
			label: 'Key announcement lead time',
			type: 'duration',
			nullable: true,
			placeholder: 'e.g. 24h',
			helper: 'How far in advance (duration) a new key is published in the JWKS before it becomes the active signing key. Takes precedence over the engine default; overridden by the EC-lifetime multiplier below.'
		},
		{
			name: 'key_announcement_lead_time_ec_multiplier',
			label: 'Lead time (EC-lifetime multiplier)',
			type: 'number',
			nullable: true,
			helper: 'Publishes the new key this many entity-configuration lifetimes before it becomes active (e.g. 5). Takes precedence over the fixed lead time when set and greater than 0.'
		}
	];

	onMount(async () => {
		try {
			options = await apiFetch<KMSRotationOptions>('GET', '/kms/rotation');
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		}
	});

	async function saveOptions(payload: Record<string, unknown>): Promise<void> {
		error = null;
		msg = null;
		try {
			options = await apiFetch<KMSRotationOptions>('PATCH', '/kms/rotation', { body: payload });
		} catch (e) {
			throw e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		}
	}

	async function rotate(revoke: boolean): Promise<void> {
		busy = true;
		error = null;
		msg = null;
		try {
			await apiFetch<void>('POST', '/kms/rotate', {
				query: {
					revoke: revoke || undefined,
					reason: revoke && reason.trim() ? reason.trim() : undefined
				}
			});
			msg = revoke ? 'Emergency rotation triggered (202) — current key revoked.' : 'Rotation triggered (202).';
			emergencyStep = 'none';
			reason = '';
		} catch (e) {
			error = e instanceof ApiError ? e : new ApiError(0, { error: 'error', error_description: String(e) });
		} finally {
			busy = false;
		}
	}
</script>

<div class="card">
	<div class="head">
		<h2>KMS Rotation</h2>
		{#if msg}<span class="ok">{msg}</span>{/if}
		{#if error}<ApiErrorBanner error={error} onDismiss={() => (error = null)} />{/if}
	</div>
	<div class="row">
		<span class="tipwrap" title="Rotate the signing key, keeping the previous key valid for the configured overlap window.">
			<ConfirmAction
				label="Trigger Rotation"
				confirmLabel="Trigger"
				className="btn-accent"
				onConfirm={() => rotate(false)}
				busy={busy}
				icon="⟳"
			/>
		</span>
		<span class="tipwrap" title="Immediately rotate AND revoke the current signing key. Disruptive — existing statements signed with the current key are invalidated.">
			<ConfirmAction
				label="Emergency Rotation"
				confirmLabel="Continue"
				onConfirm={() => {
					emergencyStep = 'modal';
				}}
				busy={busy}
				icon="⚠"
			/>
		</span>
	</div>
	<div class="pad">
		<RecordForm
			config={{ fields: OPTION_FIELDS }}
			value={options ?? {}}
			submitLabel="Save options"
			submitting={busy}
			onSubmit={saveOptions}
		/>
	</div>
</div>

{#if emergencyStep === 'modal'}
	<div class="modal-backdrop" role="presentation">
		<div class="modal modal-danger">
			<div class="modal-head">
				<h2>Emergency rotation?</h2>
				<button class="btn btn-ghost btn-sm" onclick={() => (emergencyStep = 'none')}>✕</button>
			</div>
			<p>
				This immediately rotates <strong>and revokes</strong> the current signing key. Any
				statement or entity configuration signed with the current key is invalidated, and
				clients that cached that key will break until they fetch the replacement. The new key
				will most likely not be trusted by clients yet. If this instance has a superior, you
				will most likely need to communicate the new key to that superior as well. Only use
				this if the current key is compromised or must be retired at once.
			</p>
			<label class="revoke">
				Reason (optional)
				<input class="input" placeholder="e.g. private key compromised" bind:value={reason} maxlength="500" />
			</label>
			<div class="actions">
				<button class="btn" onclick={() => (emergencyStep = 'none')} disabled={busy}>Cancel</button>
				<button class="btn btn-danger" onclick={() => rotate(true)} disabled={busy}>
					{#if busy}<span class="spinner"></span>{/if}
					Confirm emergency rotation
				</button>
			</div>
		</div>
	</div>
{/if}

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
	.tipwrap {
		display: inline-block;
	}
	.revoke {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 13px;
		margin: var(--sp-3) 0;
	}
	.pad {
		margin-top: var(--sp-3);
	}
</style>
