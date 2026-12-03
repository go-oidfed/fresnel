<script lang="ts">
	import { page } from '$app/state';
</script>

<div class="page">
	<div class="card notfound">
		<h1>Not found</h1>
		<p class="muted">
			No page at <code class="mono">{page.url.pathname}</code>.
		</p>
		<p class="muted">
			This can mean the route does not exist, or that this instance does not report the API feature behind
			it (unsupported surfaces are hidden entirely).
		</p>
		<a class="btn" href="/">Back to dashboard</a>
	</div>
</div>

<style>
	.notfound {
		max-width: 560px;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		align-items: flex-start;
		margin: var(--sp-7) auto 0;
	}
</style>
