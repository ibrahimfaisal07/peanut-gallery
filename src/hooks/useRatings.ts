import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './useAuth';
import { sortByRank, type RankMode } from '../lib/elo';
import { supabase } from '../lib/supabase';
import { fetchMoviesByIds } from '../lib/tmdb';
import type { Rating } from '../types/database';
import type { Movie } from '../types/media';

export const RATINGS_PAGE_SIZE = 50;

export interface RankedMovie {
  rating: Rating;
  movie: Movie | null;
}

export function useRatings(mode: RankMode = 'score-banded') {
  const { user } = useAuth();
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [visibleCount, setVisibleCount] = useState(RATINGS_PAGE_SIZE);
  const [moviesById, setMoviesById] = useState<Map<number, Movie>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleCountRef = useRef(visibleCount);
  const modeRef = useRef(mode);

  useEffect(() => {
    visibleCountRef.current = visibleCount;
  }, [visibleCount]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const hydrateIds = useCallback(async (ids: readonly number[]) => {
    if (ids.length === 0) return;
    const hydrated = await fetchMoviesByIds(ids);
    setMoviesById((prev) => {
      const next = new Map(prev);
      for (const [id, movie] of hydrated) {
        next.set(id, movie);
      }
      return next;
    });
  }, []);

  const load = useCallback(
    async (kind: 'initial' | 'refresh' | 'silent' = 'initial') => {
      if (!user) return;

      if (kind === 'refresh') {
        setRefreshing(true);
      } else if (kind === 'initial') {
        setLoading(true);
      }
      setError(null);

      try {
        const { data, error: queryError } = await supabase
          .from('ratings')
          .select('*')
          .eq('user_id', user.id)
          .eq('media_type', 'movie');

        if (queryError) {
          throw new Error(`Failed to load ratings: ${queryError.message}`);
        }

        const rows = ((data ?? []) as Rating[]).map((row) => ({
          ...row,
          score: Number(row.score),
          elo: Number(row.elo),
        }));
        setRatings(rows);

        const targetLimit =
          kind === 'refresh' ? RATINGS_PAGE_SIZE : visibleCountRef.current;
        if (kind === 'refresh') {
          setVisibleCount(RATINGS_PAGE_SIZE);
        }

        if (rows.length > 0) {
          const sorted = sortByRank(rows, modeRef.current);
          const sliceIds = sorted
            .slice(0, targetLimit)
            .map((row) => row.media_id);
          await hydrateIds(sliceIds);
        } else {
          setMoviesById(new Map());
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not load rankings.';
        setError(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, hydrateIds],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  const sortedRatings = useMemo(
    () => sortByRank(ratings, mode),
    [ratings, mode],
  );

  // If switching sort mode brings unhydrated movies into the visible slice, hydrate them.
  useEffect(() => {
    const visibleSlice = sortedRatings.slice(0, visibleCount);
    const missingIds = visibleSlice
      .map((row) => row.media_id)
      .filter((id) => !moviesById.has(id));

    if (missingIds.length === 0) return;

    let cancelled = false;
    void fetchMoviesByIds(missingIds)
      .then((hydrated) => {
        if (cancelled) return;
        setMoviesById((prev) => {
          const next = new Map(prev);
          for (const [id, movie] of hydrated) {
            next.set(id, movie);
          }
          return next;
        });
      })
      .catch(() => {
        // Non-blocking fallback when re-sorting.
      });

    return () => {
      cancelled = true;
    };
  }, [sortedRatings, visibleCount, moviesById]);

  const loadMore = useCallback(async () => {
    if (loadingMore || visibleCount >= sortedRatings.length) return;

    const nextCount = Math.min(
      sortedRatings.length,
      visibleCount + RATINGS_PAGE_SIZE,
    );
    const nextSliceIds = sortedRatings
      .slice(visibleCount, nextCount)
      .map((row) => row.media_id);

    setLoadingMore(true);
    try {
      await hydrateIds(nextSliceIds);
      setVisibleCount(nextCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load more rankings.',
      );
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, visibleCount, sortedRatings, hydrateIds]);

  const items = useMemo<RankedMovie[]>(
    () =>
      sortedRatings.slice(0, visibleCount).map((rating) => ({
        rating,
        movie: moviesById.get(rating.media_id) ?? null,
      })),
    [sortedRatings, visibleCount, moviesById],
  );

  const hasMore = visibleCount < sortedRatings.length;
  const remainingCount = Math.max(0, sortedRatings.length - visibleCount);

  return {
    items,
    allRatings: sortedRatings,
    totalCount: sortedRatings.length,
    hasMore,
    remainingCount,
    loading,
    loadingMore,
    refreshing,
    error,
    loadMore,
    refresh: () => load('refresh'),
    reload: () => load('initial'),
    sync: () => load('silent'),
  };
}
