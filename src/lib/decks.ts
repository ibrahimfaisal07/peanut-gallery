import { supabase } from './supabase';
import { fetchDeckPage, fetchGenres, getPosterUrl } from './tmdb';
import type { Deck, DeckAccent } from '../types/database';
import type { Movie } from '../types/media';

export interface DeckPreview {
  posterUrls: string[];
  totalCards: number;
  swipedCards: number;
}

interface CachedDeckResponse {
  movies: Movie[];
  totalResults: number;
}

const MAX_DISPLAY_CARDS = 100;
const previewCache = new Map<string, CachedDeckResponse>();
const deckMemberIdCache = new Map<string, Set<number>>();

export function clearDeckPreviewCache(): void {
  previewCache.clear();
  deckMemberIdCache.clear();
}

function matchesGenreExpression(
  movieGenres: readonly number[],
  expr: string,
): boolean {
  if (expr.includes('|')) {
    const anyIds = expr.split('|').map(Number);
    return anyIds.some((id) => movieGenres.includes(id));
  }
  const allIds = expr.split(',').map(Number);
  return allIds.every((id) => movieGenres.includes(id));
}

/**
 * Fast local match for pure genre/year/era discover decks so rated movies from any TMDB
 * page are included. Returns `null` when the deck needs TMDB membership lookup
 * (franchises, studios, directors, actors).
 */
export function matchesLocalDeckFilter(
  deck: Deck,
  movie: Movie,
): boolean | null {
  if (deck.tmdb_kind !== 'discover') return null;

  const params = deck.tmdb_params;
  if (
    params.with_companies ||
    params.with_people ||
    params.with_cast ||
    params.with_crew ||
    params.with_keywords
  ) {
    return null;
  }

  if (params.with_genres && !matchesGenreExpression(movie.genre_ids, params.with_genres)) {
    return false;
  }

  if (params.primary_release_year !== undefined) {
    const year = Number(movie.release_date.slice(0, 4));
    if (year !== params.primary_release_year) return false;
  }

  const gte = params['primary_release_date.gte'];
  if (gte && (!movie.release_date || movie.release_date < gte)) {
    return false;
  }

  const lte = params['primary_release_date.lte'];
  if (lte && (!movie.release_date || movie.release_date > lte)) {
    return false;
  }

  if (
    params['vote_count.gte'] !== undefined &&
    movie.vote_count < params['vote_count.gte']
  ) {
    return false;
  }

  return true;
}

/**
 * Fetches and caches the TMDB movie IDs belonging to a deck (used to filter Ranks by
 * franchises, studios, directors, and actors).
 */
export async function fetchDeckMovieIdSet(slug: string): Promise<Set<number>> {
  const existing = deckMemberIdCache.get(slug);
  if (existing) return existing;

  const ids = new Set<number>();
  const firstPage = await fetchDeckPage(slug, 1);
  for (const movie of firstPage.results) {
    ids.add(movie.id);
  }

  const maxPages = Math.min(firstPage.total_pages, 3);
  if (maxPages > 1) {
    const rest = await Promise.all(
      Array.from({ length: maxPages - 1 }, (_, idx) =>
        fetchDeckPage(slug, idx + 2),
      ),
    );
    for (const page of rest) {
      for (const movie of page.results) {
        ids.add(movie.id);
      }
    }
  }

  deckMemberIdCache.set(slug, ids);
  return ids;
}

const GENRE_ACCENTS: readonly DeckAccent[] = [
  'cobalt',
  'lime',
  'tangerine',
  'surface',
];

/**
 * Loads curated decks from `public.decks` and automatically appends all 19 official
 * TMDB genres as dynamic `genre-<id>` decks (deduped against any curated rows).
 */
export async function fetchAllDecks(): Promise<Deck[]> {
  const [curated, genres] = await Promise.all([
    fetchFeaturedDecks(),
    fetchGenres().catch(() => []),
  ]);

  const existingGenreIds = new Set<string>();
  const existingSlugs = new Set<string>();
  for (const deck of curated) {
    existingSlugs.add(deck.slug);
    if (
      deck.category === 'genre' &&
      deck.tmdb_kind === 'discover' &&
      deck.tmdb_params.with_genres &&
      /^\d+$/.test(deck.tmdb_params.with_genres)
    ) {
      existingGenreIds.add(deck.tmdb_params.with_genres);
    }
  }

  const dynamicGenreDecks: Deck[] = [];
  genres.forEach((genre, index) => {
    const slug = `genre-${genre.id}`;
    if (existingSlugs.has(slug) || existingGenreIds.has(String(genre.id))) {
      return;
    }
    dynamicGenreDecks.push({
      slug,
      title: genre.name,
      subtitle: `Top ${genre.name.toLowerCase()} movies`,
      category: 'genre',
      accent: GENRE_ACCENTS[index % GENRE_ACCENTS.length],
      tmdb_kind: 'discover',
      tmdb_params: {
        with_genres: String(genre.id),
        sort_by: 'vote_count.desc',
      },
      sort_order: 60 + index,
      is_featured: true,
    });
  });

  return [...curated, ...dynamicGenreDecks];
}

export async function fetchFeaturedDecks(): Promise<Deck[]> {
  const { data, error } = await supabase
    .from('decks')
    .select('*')
    .eq('is_featured', true)
    .order('sort_order', { ascending: true });

  if (error) {
    throw new Error(`Failed to load decks: ${error.message}`);
  }

  return (data ?? []) as Deck[];
}

/**
 * Returns movie IDs that must not repeat: already rated, marked seen, or saved to Watch Later.
 * Movies marked 'not_seen' ("Haven't") are intentionally NOT excluded so they can appear again.
 */
export async function fetchExcludedMovieIds(
  userId: string,
): Promise<Set<number>> {
  const [entriesResult, ratingsResult] = await Promise.all([
    supabase
      .from('entries')
      .select('media_id')
      .eq('user_id', userId)
      .eq('media_type', 'movie')
      .in('status', ['seen', 'later']),
    supabase
      .from('ratings')
      .select('media_id')
      .eq('user_id', userId)
      .eq('media_type', 'movie'),
  ]);

  if (entriesResult.error) {
    throw new Error(`Failed to load entries: ${entriesResult.error.message}`);
  }
  if (ratingsResult.error) {
    throw new Error(`Failed to load ratings: ${ratingsResult.error.message}`);
  }

  const excluded = new Set<number>();
  for (const row of (entriesResult.data ?? []) as { media_id: number }[]) {
    excluded.add(row.media_id);
  }
  for (const row of (ratingsResult.data ?? []) as { media_id: number }[]) {
    excluded.add(row.media_id);
  }
  return excluded;
}

export async function fetchDeckPreview(
  slug: string,
  excludedIds: ReadonlySet<number>,
): Promise<DeckPreview> {
  let cached = previewCache.get(slug);

  if (!cached) {
    const response = await fetchDeckPage(slug, 1);
    cached = {
      movies: response.results,
      totalResults: response.total_results,
    };
    previewCache.set(slug, cached);
  }

  const posterUrls = cached.movies
    .map((movie) => getPosterUrl(movie.poster_path, 'w342'))
    .filter((url): url is string => url !== null)
    .slice(0, 3);

  const completedInPage = cached.movies.reduce(
    (count, movie) => (excludedIds.has(movie.id) ? count + 1 : count),
    0,
  );

  const totalCards = Math.min(cached.totalResults, MAX_DISPLAY_CARDS);

  return {
    posterUrls,
    totalCards,
    swipedCards: Math.min(completedInPage, totalCards),
  };
}
