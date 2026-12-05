<script lang="ts">
	import type { PageServerData } from './$types';
	import { onMount } from 'svelte';
	import { ArrowLeft, ExternalLink, Loader2, Newspaper } from '@lucide/svelte';
	import NewsContent from '#lib/components/news/news-content.svelte';
	import { NewsFeedStore } from '#lib/stores/news-feed.svelte.js';

	let { data }: { data: PageServerData } = $props();

	// Seeded once from the load and owned from there: older pages are appended.
	// svelte-ignore state_referenced_locally
	const feed = new NewsFeedStore(data.news, data.mark);

	function formatDate(unixSeconds: number): string {
		return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		});
	}

	onMount(() => void feed.markRead());
</script>

<svelte:head><title>News</title></svelte:head>

<div class="mx-auto max-w-3xl">
	<div class="mb-6">
		<a
			href="/dashboard"
			class="inline-flex items-center gap-1.5 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
			aria-label="Back to dashboard"
		>
			<ArrowLeft class="h-5 w-5" />
		</a>
	</div>

	<div class="mb-6 flex items-center gap-3">
		<Newspaper class="h-6 w-6 text-muted-foreground" />
		<h1 class="text-2xl font-bold text-foreground">News</h1>
		{#if feed.newCount > 0}
			<span
				class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-fill px-1.5 text-xs font-medium text-primary-foreground"
			>
				{feed.newCount} new
			</span>
		{/if}
	</div>

	{#if feed.items.length === 0}
		<p class="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
			No news yet.
		</p>
	{:else}
		<div class="space-y-4">
			{#each feed.items as item (item.id)}
				{@const unread = feed.isUnread(item)}
				<article
					class="rounded-lg border bg-card p-5 shadow-sm {unread
						? 'border-primary/60 ring-1 ring-primary/30'
						: 'border-border'}"
				>
					<div class="mb-2 flex items-start justify-between gap-3">
						<h2 class="text-lg font-semibold text-card-foreground">{item.title}</h2>
						{#if unread}
							<span
								class="mt-0.5 shrink-0 rounded-full bg-primary-fill px-2 py-0.5 text-xs font-medium text-primary-foreground"
							>
								New
							</span>
						{/if}
					</div>
					<p class="mb-3 text-xs text-muted-foreground">{formatDate(item.created_at)}</p>

					{#if item.attachment?.path}
						<img
							src={item.attachment.path}
							alt=""
							loading="lazy"
							class="mb-3 max-h-80 w-full rounded-md object-cover"
						/>
					{/if}

					<NewsContent content={item.content} />

					{#if item.video_url}
						<a
							href={item.video_url}
							target="_blank"
							rel="noopener noreferrer"
							class="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
						>
							<ExternalLink class="h-4 w-4" />
							Open link
						</a>
					{/if}
				</article>
			{/each}
		</div>

		{#if feed.hasMore}
			<div class="mt-6 flex flex-col items-center gap-2">
				<button
					type="button"
					onclick={() => feed.loadMore()}
					disabled={feed.loadingMore}
					class="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-60"
				>
					{#if feed.loadingMore}
						<Loader2 class="h-4 w-4 animate-spin" />
					{/if}
					Older news
				</button>
				{#if feed.loadMoreError}
					<p class="text-sm text-destructive">{feed.loadMoreError}</p>
				{/if}
			</div>
		{/if}
	{/if}
</div>
