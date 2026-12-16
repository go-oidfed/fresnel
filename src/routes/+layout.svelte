<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { useAuth, isAuthenticated, logout } from '#lib/api/auth.svelte.ts';
	import { useInfo, loadInfo, resetInfo, featureState, canRead } from '#lib/api/info.svelte.ts';
	import { config, loadConfig } from '#lib/config.svelte.ts';
	import { NAV } from '#lib/features.ts';
	import { pathPrivilegeGroup } from '#lib/privileges.ts';
	import { setUnauthorizedHandler } from '#lib/api/errors.ts';

	const auth = useAuth();
	const infoState = useInfo();
	let showSidebar = $derived(isAuthenticated() && page.url.pathname !== '/login');

	const currentGroup = $derived(pathPrivilegeGroup(page.url.pathname) ?? '');
	const pageDenied = $derived(currentGroup !== '' && !canRead(currentGroup));

	$effect(() => {
		loadConfig();
	});

	$effect(() => {
		setUnauthorizedHandler(() => {
			resetInfo();
			goto('/login?expired=1');
		});
		return () => setUnauthorizedHandler(null);
	});

	$effect(() => {
		// The stored session only resolves once /config.yaml has been parsed
		// (it belongs to a specific endpoint), so do not bounce to the login
		// screen before the config is ready.
		if (config().ready && !isAuthenticated() && page.url.pathname !== '/login') {
			goto('/login', { replaceState: true });
		}
	});

	// Load /info once per app start, and only after config has resolved: until
	// then apiBase is the built-in default (not the configured /config.yaml
	// value), so an early request would hit the wrong host. Do NOT auto-retry:
	// loadInfo() sets loading=false on failure, which would re-trigger this
	// effect and hot-loop the API (every failed attempt re-fires the request —
	// hundreds per second, each with a CORS preflight). Explicit reloads exist:
	// the login submit and the About page's Refresh button (both loadInfo(true)).
	let infoRequested = false;
	$effect(() => {
		if (showSidebar && config().ready && !infoState.loading && !infoRequested) {
			infoRequested = true;
			loadInfo().catch(() => {
				/* error shown in Instance nav/About pages */
			});
		}
	});

	async function doLogout(): Promise<void> {
		await logout();
		resetInfo();
		goto('/login');
	}
</script>

{#if !config().ready}
	<div class="gate">
		<div class="spinner"></div>
		<span class="muted">Loading configuration…</span>
	</div>
{:else if page.url.pathname === '/login'}
	<main class="bare">
		{@render children()}
	</main>
{:else if !isAuthenticated()}
	<div class="gate">
		<div class="spinner"></div>
		<span class="muted">Redirecting to login…</span>
	</div>
{:else}
	<div class="shell">
		<aside class="sidebar">
			<div class="brand">
				<img class="logo" src="/fresnel.svg" alt="Fresnel logo" />
				<div>
					<div class="title">Fresnel</div>
					<div class="sub mono">admin console</div>
				</div>
			</div>
			<nav>
				{#each NAV as group (group.title)}
					{#if group.items.some((i) => !i.header && featureState(i.feature) === 'supported' && (!i.group || canRead(i.group)))}
						<div class="group">{group.title}</div>
						{#each group.items as item (item.label)}
							{#if item.header}
								<span class="nav-head">{item.label}</span>
							{:else if featureState(item.feature) === 'supported' && (!item.group || canRead(item.group))}
								<a
									href={item.href}
									class:active={!!item.href &&
										(page.url.pathname === item.href ||
											(item.href !== '/' && page.url.pathname.startsWith(item.href)))}
									class:nav-sub={item.indent}
								>
									{item.label}
								</a>
							{:else if featureState(item.feature) === 'disabled'}
								<span
									class="nav-disabled"
									class:nav-sub={item.indent}
									title="Supported by this software, but not enabled on this instance"
								>
									<span>{item.label}</span>
									<em class="tag">not enabled</em>
								</span>
							{/if}
						{/each}
					{/if}
				{/each}
			</nav>
			<div class="foot">
				<div class="who mono">
					<a class="who-name" href="/preferences" title="Preferences">
						{auth.value?.mode === 'basic' || auth.value?.mode === 'session' ? auth.value.user : 'token'}
					</a>
					<button class="btn btn-ghost btn-sm" onclick={doLogout}>Sign out</button>
				</div>
			</div>
		</aside>
		<main class="content">
			{#if infoState.error && !infoState.loading}
				<div class="notice">Could not load /info: {infoState.error}</div>
			{:else if pageDenied}
				<div class="denied">
					<h1>No access</h1>
					<p class="muted">This principal lacks the <code>{currentGroup}:ro</code> privilege for this section.</p>
				</div>
			{:else}
				{@render children()}
			{/if}
		</main>
	</div>
{/if}

<style>
	.bare {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: var(--sp-4);
	}

	.gate {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
	}
	.denied {
		padding: var(--sp-6);
	}
	.denied code {
		font-family: var(--mono);
		background: var(--surface-2);
		padding: 1px 5px;
		border-radius: var(--r-sm);
	}

	.shell {
		display: flex;
		min-height: 100vh;
		max-width: 1920px;
		margin: 0 auto;
		border-inline: 1px solid var(--border); /* frame the centered column incl. the sidebar */
	}

	.sidebar {
		width: 232px;
		flex: none;
		background: var(--surface);
		border-right: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		position: sticky;
		top: 0;
		height: 100vh;
		overflow-y: auto;
	}

	.brand {
		display: flex;
		gap: var(--sp-2);
		align-items: center;
		padding: var(--sp-4);
		border-bottom: 1px solid var(--border);
	}

	.logo {
		width: 26px;
		height: 26px;
		display: block;
	}

	.title {
		font-weight: 650;
		font-size: 14.5px;
	}

	.sub {
		font-size: 11px;
		color: var(--muted);
	}

	nav {
		padding: var(--sp-3) var(--sp-2);
		flex: 1;
	}

	.group {
		font-size: 10.5px;
		text-transform: uppercase;
		letter-spacing: 1px;
		color: var(--muted);
		padding: var(--sp-3) var(--sp-2) var(--sp-1);
		font-weight: 650;
	}

	nav a {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 10px;
		border-radius: var(--r-sm);
		color: var(--fg);
		font-size: 13px;
		text-decoration: none;
	}

	nav a:hover {
		background: #ffffff08;
	}

	nav a.active {
		background: var(--accent-dim);
		color: color-mix(in srgb, var(--accent) 45%, white);
	}

	nav .nav-sub {
		margin-left: 14px;
		padding-left: 12px;
		border-inline-start: 1px solid var(--border);
		font-size: 12px;
	}
	.nav-head {
		display: block;
		font-size: 11px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.6px;
		color: var(--fg);
		padding: 7px 10px 4px;
	}

	.foot {
		padding: var(--sp-3);
		border-top: 1px solid var(--border);
	}

	.who {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2);
		font-size: 12px;
	}

	.who-name {
		color: var(--muted);
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.who-name:hover {
		color: var(--accent);
		text-decoration: underline;
	}

	.content {
		flex: 1;
		padding: var(--sp-5);
		min-width: 0;
	}

	.notice {
		background: #f0b4291a;
		border: 1px solid #f0b42955;
		color: var(--warning);
		border-radius: var(--r-sm);
		padding: 8px 12px;
		font-size: 12.5px;
		font-family: var(--mono);
		margin-bottom: var(--sp-4);
		word-break: break-word;
	}

	.nav-disabled {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 10px;
		border-radius: var(--r-sm);
		color: var(--muted);
		font-size: 13px;
		opacity: 0.55;
	}

	.nav-disabled .tag {
		font-style: normal;
		font-size: 9.5px;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: var(--warning);
		border: 1px solid #f0b42955;
		border-radius: 999px;
		padding: 1px 6px;
	}
</style>
