<script lang="ts">
	import { goto } from '$app/navigation';
	import { login } from '#lib/api/auth.svelte.ts';
	import { loadInfo } from '#lib/api/info.svelte.ts';
	import { config, selectEndpoint } from '#lib/config.svelte.ts';
	import type { LoginResult } from '#lib/api/auth.svelte.ts';
	import { onMount } from 'svelte';
	import { page } from '$app/state';

	// The login screen targets the active deployment: when several are
	// configured, the picker below switches the endpoint (apiBase, auth method,
	// and theme accent all follow it). Credentials are collected per endpoint.
	const cfg = $derived(config().value);
	const deployments = $derived(cfg.deployments);
	const endpoint = $derived(cfg.endpoint);
	const apiBase = $derived(endpoint.apiBase);
	const mode = $derived(endpoint.auth.method);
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
			<div class="muted">Sign in to <span class="mono">{endpoint.name}</span></div>
		</div>
	</div>

	<form class="form" onsubmit={(e) => { e.preventDefault(); submit(); }}>
		{#if deployments.length > 1}
			<label class="field">
				Deployment
				<select
					class="select"
					id="login-endpoint"
					value={endpoint.apiBase}
					onchange={(e) => selectEndpoint((e.currentTarget as HTMLSelectElement).value)}
				>
					{#each deployments as d (d.apiBase)}
						<option value={d.apiBase}>{d.name} · {d.apiBase}</option>
					{/each}
				</select>
			</label>
		{/if}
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
					Sent via the <span class="mono">{endpoint.auth.tokenHeader}</span> header
					({#if endpoint.auth.tokenHeader.toLowerCase() === 'authorization'}as <span class="mono">{endpoint.auth.tokenPrefix || ''} &lt;token&gt;</span>{:else}raw{/if}) — set in <code>static/config.yaml</code>.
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
		Credentials are validated against the admin API ({#if mode === 'basic'}<code>POST /login</code> when the instance supports session tokens{:else}an authenticated /info probe{/if}) and stored in session storage for this tab only.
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
