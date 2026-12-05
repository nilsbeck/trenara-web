<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';
	import { Loader2 } from '@lucide/svelte';
	import { clearOfflinePlan } from '#lib/utils/offline-plan.js';
	import { clearRaceTarget } from '#lib/utils/race-target.js';

	let formLoading = $state(false);
	let { form, data }: { form: ActionData; data: PageData } = $props();

	// Signed out, however it happened — the logout button, an expired session,
	// a different runner about to sign in on this device — so the plan kept for
	// offline use (`#lib/utils/offline-plan`) goes. It lives in this browser's
	// storage, out of the server's reach, and would otherwise be the one piece
	// of the last runner's plan to outlive their session. Storage is outside
	// Svelte; hence an effect. The race time chosen on this device goes with it
	// (`#lib/utils/race-target`): logout removes it on the server, and this
	// covers a session that ended without the button.
	$effect(() => {
		clearOfflinePlan();
		clearRaceTarget();
	});
</script>

<div class="flex min-h-screen flex-col items-center justify-center px-6 py-12">
	<div class="w-full max-w-sm space-y-8">
		<div class="flex flex-col items-center text-center">
			<img src="/logo.svg" alt="" width="64" height="64" class="mb-4 h-16 w-16" />
			<h1 class="text-3xl font-bold tracking-tight text-foreground">Trainara</h1>
			<p class="mt-1 text-xs text-muted-foreground">An unofficial Trenara client</p>
		</div>

		{#if form?.message}
			<div
				class="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
			>
				{form.message}
			</div>
		{/if}

		<form
			class="space-y-4"
			action="?/login"
			method="POST"
			use:enhance={() => {
				formLoading = true;
				return async ({ update }) => {
					formLoading = false;
					update();
				};
			}}
		>
			<!--
				Where the guard turned them away from, carried through the form
				rather than the query string: `action="?/login"` replaces the query
				entirely, so a `next` parameter would not survive the submit.
			-->
			<input type="hidden" name="next" value={data.next} />

			<div class="space-y-2">
				<label for="username" class="block text-sm font-medium text-foreground">Email</label>
				<input
					type="email"
					name="username"
					id="username"
					autocomplete="username"
					required
					class="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
					placeholder="you@example.com"
				/>
			</div>

			<div class="space-y-2">
				<label for="password" class="block text-sm font-medium text-foreground">Password</label>
				<input
					type="password"
					name="password"
					id="password"
					autocomplete="current-password"
					required
					class="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
				/>
			</div>

			<button
				type="submit"
				disabled={formLoading}
				class="flex w-full items-center justify-center rounded-md bg-primary-fill px-3 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary-fill/90 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:opacity-50"
			>
				{#if formLoading}
					<Loader2 class="mr-2 h-4 w-4 animate-spin" />
				{/if}
				Sign in
			</button>
		</form>

		<p class="text-center text-xs text-muted-foreground">
			This is an unofficial, unaffiliated third-party client. It is not developed, endorsed or
			supported by Trenara. A valid subscription for the official Trenara app is required to use it.
		</p>
	</div>
</div>
