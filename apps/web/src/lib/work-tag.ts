import { revalidateTag } from "next/cache";

/**
 * Cache tag for one public work, shared by the public page (which assigns it)
 * and every server route that changes what that page shows.
 */
export function workTag(artist: string, slug: string): string {
  return `work:${artist}/${slug}`;
}

/**
 * Drop the cached public page for a work so the next visit reads Stellar and
 * Supabase again. Called after each write; without it the page would keep
 * showing the previous state for up to a minute.
 */
export function refreshPublicWork(artist: string, slug: string): void {
  revalidateTag(workTag(artist, slug), { expire: 0 });
}
