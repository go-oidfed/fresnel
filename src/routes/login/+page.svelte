<script lang="ts">
	import { goto } from '$app/navigation';
	import { login } from '$lib/api/auth.svelte';
	import { loadInfo } from '$lib/api/info.svelte';
	import { config } from '$lib/config.svelte';
	import type { LoginResult } from '$lib/api/auth.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';

	// API base and auth method are fixed by config (see static/config.yaml);
	// the login screen only collects the credentials.
	const cfg = $derived(config().value);
	const apiBase = $derived(cfg.admin.apiBase);
	const mode = $derived(cfg.auth.method);
	let user = $state('');
	let credential = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);

	onMount(() => {
		if (page.url.searchParams.get('expired')) notice = 'Session expired — sign in again.';
	});

	async function submit(): Promise<void> {
		error = null;
		notice = null;
		busy = true;
		try {
			const r: LoginResult = await login(apiBase, mode, user, credential);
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
			} else if (r.session) {
				notice = 'Signed in with a session token — it expires automatically and is revoked on sign out.';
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
		{#if mode === 'basic'}
			<label class="field">
				Username
				<input class="input" id="login-user" bind:value={user} autocomplete="username" />
			</label>
			<label class="field">
				Password
				<input class="input mono" id="login-cred" type="password" bind:value={credential} autocomplete="current-password" />
			</label>
		{:else}
			<label class="field">
				Token
				<input class="input mono" id="login-cred" type="password" bind:value={credential} autocomplete="off" placeholder="Bearer token" />
				<span class="helper">
					Sent via the <span class="mono">{cfg.auth.tokenHeader}</span> header
					({#if cfg.auth.tokenHeader.toLowerCase() === 'authorization'}as <span class="mono">{cfg.auth.tokenPrefix || ''} &lt;token&gt;</span>{:else}raw{/if}) — set in <code>static/config.yaml</code>.
				</span>
			</label>
		{/if}

		{#if error}<div class="err">{error}</div>{/if}
		{#if notice}<div class="ok">{notice}</div>{/if}

		<button class="btn btn-accent btn-lg" id="login-submit" type="submit" disabled={busy}>
			{#if busy}<span class="spinner"></span>{/if}
			Connect
		</button>
	</form>

	<div class="muted tip">
		Credentials are validated against the admin API ({#if mode === 'basic'}<code>POST /login</code> when the instance supports session tokens{:else}an authenticated /info probe{/if}) and stored in session storage for this tab only. API endpoint and auth method are fixed by <code>static/config.yaml</code>.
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
