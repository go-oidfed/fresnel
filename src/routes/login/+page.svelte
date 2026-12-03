<script lang="ts">
	import { goto } from '$app/navigation';
	import { login } from '$lib/api/auth.svelte';
	import { loadInfo } from '$lib/api/info.svelte';
	import { config } from '$lib/config.svelte';
	import type { LoginResult } from '$lib/api/auth.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';

	let baseUrl = $state(config().value.admin.apiBase);
	let mode = $state<'basic' | 'token'>('basic');
	let user = $state('');
	let credential = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);

	onMount(() => {
		if (page.url.searchParams.get('expired')) notice = 'Session expired — sign in again.';
		if (baseUrl) {
			// Pre-fill from a stored session (stale instance URL) if any.
			const stored = sessionStorage.getItem('fed-admin-auth');
			if (stored) {
				try {
					const v = JSON.parse(stored);
					if (v?.baseUrl) baseUrl = v.baseUrl;
				} catch {
					/* ignore */
				}
			}
		}
	});

	async function submit(): Promise<void> {
		error = null;
		notice = null;
		busy = true;
		try {
			const r: LoginResult = await login(baseUrl, mode, user, credential);
			if (!r.ok) {
				error = r.error ?? 'login failed';
				return;
			}
			if (r.challenged === false) {
				if (r.verified === false) {
					notice =
						'This instance serves /info without auth and no authenticated endpoint could confirm the credentials — they will be validated on the first API request.';
				} else {
					notice = 'This instance serves /info without auth; credentials verified via an authenticated endpoint.';
				}
			}
			await loadInfo(true).catch(() => {});
			goto('/');
		} finally {
			busy = false;
		}
	}
</script>

<div class="card login">
	<div class="head">
		<img class="logo" src="/fresnel.svg" alt="Fresnel logo" />
		<div>
			<h1>Fresnel</h1>
			<div class="muted">Sign in to the admin API</div>
		</div>
	</div>

	<form class="form" onsubmit={(e) => { e.preventDefault(); submit(); }}>
		<label class="field">
			API base URL
			<input class="input mono" id="login-base" bind:value={baseUrl} placeholder="http://localhost:8765/api/admin/v2" spellcheck="false" />
			<span class="helper">Everything up to <code>/api/admin/v2</code>.</span>
		</label>

		<fieldset class="modes">
			<legend>Auth method</legend>
			<label>
				<input class="checkbox" type="radio" name="mode" value="basic" bind:group={mode} checked />
				HTTP Basic — username + password
			</label>
			<label>
				<input class="checkbox" type="radio" name="mode" value="token" bind:group={mode} />
				Token — sent via header (<span class="mono">Authorization: Bearer …</span> by default, configurable via the <code>auth.tokenHeader</code> config value)
			</label>
		</fieldset>

		{#if mode === 'basic'}
			<label class="field">
				Username
				<input class="input" id="login-user" bind:value={user} autocomplete="username" />
			</label>
		{/if}
		<label class="field">
			{mode === 'basic' ? 'Password' : 'Token'}
			<input class="input mono" id="login-cred" type="password" bind:value={credential} autocomplete={mode === 'basic' ? 'current-password' : 'off'} />
		</label>

		{#if error}<div class="err">{error}</div>{/if}
		{#if notice}<div class="ok">{notice}</div>{/if}

		<button class="btn btn-accent btn-lg" id="login-submit" type="submit" disabled={busy}>
			{#if busy}<span class="spinner"></span>{/if}
			Connect
		</button>
	</form>

	<div class="muted tip">
		Credentials are validated against <code>GET /info</code> and stored in session storage for this tab only.
	</div>
</div>

<style>
	.login {
		width: min(460px, 100%);
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.head {
		display: flex;
		gap: var(--sp-3);
		align-items: center;
	}
	.logo {
		width: 40px;
		height: 40px;
		display: block;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.modes {
		border: 1px solid var(--border);
		border-radius: var(--r);
		padding: var(--sp-3);
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		background: var(--bg);
	}
	.modes legend {
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
		padding: 0 var(--sp-1);
	}
	.modes label {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		font-size: 13px;
		line-height: 1.4;
	}
	.err {
		color: var(--error);
		font-size: 13px;
		font-family: var(--mono);
	}
	.ok {
		color: var(--warning);
		font-size: 13px;
	}
	.tip {
		font-size: 12px;
	}
</style>
