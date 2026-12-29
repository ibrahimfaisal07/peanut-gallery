import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from './useAuth';
import { supabase } from '../lib/supabase';
import { handleSwipeAction } from '../lib/swipeActions';
import { cacheMovies, fetchMoviesByIds } from '../lib/tmdb';
import type { Entry } from '../types/database';
import type { Movie } from '../types/media';

export interface WatchLaterItem {
  mediaId: number;
  movie: Movie | null;
  friendUsernames: string[];
}

export function useWatchLater() {
  const { user } = useAuth();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moviesById, setMoviesById] = useState<Map<number, Movie>>(new Map());
  const [friendsByMediaId, setFriendsByMediaId] = useState<
    Map<number, string[]>
  >(new Map());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
      if (!user) return;

      if (mode === 'refresh') {
        setRefreshing(true);
      } else if (mode === 'initial') {
        setLoading(true);
      }
      setError(null);

      try {
        const { data, error: queryError } = await supabase
          .from('entries')
          .select('*')
          .eq('user_id', user.id)
          .eq('media_type', 'movie')
          .eq('status', 'later');

        if (queryError) {
          throw new Error(`Failed to load Watch later: ${queryError.message}`);
        }

        const rows = (data ?? []) as Entry[];
        setEntries(rows);

        if (rows.length === 0) {
          setMoviesById(new Map());
          setFriendsByMediaId(new Map());
          return;
        }

        const mediaIds = rows.map((row) => row.media_id);

        const [hydrated, friendEntriesRes] = await Promise.all([
          fetchMoviesByIds(mediaIds),
          supabase
            .from('entries')
            .select('user_id, media_id')
            .eq('media_type', 'movie')
            .eq('status', 'later')
            .neq('user_id', user.id)
            .in('media_id', mediaIds),
        ]);

        setMoviesById(hydrated);

        const friendRows = (friendEntriesRes.data ?? []) as {
          user_id: string;
          media_id: number;
        }[];

        if (friendRows.length > 0) {
          const friendUserIds = Array.from(
            new Set(friendRows.map((row) => row.user_id)),
          );
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, username')
            .in('id', friendUserIds);

          const usernameById = new Map<string, string>();
          for (const profile of (profilesData ?? []) as {
            id: string;
            username: string;
          }[]) {
            usernameById.set(profile.id, profile.username);
          }

          const grouped = new Map<number, string[]>();
          for (const row of friendRows) {
            const username = usernameById.get(row.user_id);
            if (!username) continue;
            const list = grouped.get(row.media_id) ?? [];
            if (!list.includes(username)) {
              list.push(username);
            }
            grouped.set(row.media_id, list);
          }
          setFriendsByMediaId(grouped);
        } else {
          setFriendsByMediaId(new Map());
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not load Watch later.';
        setError(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  const addMovie = useCallback(
    async (movie: Movie) => {
      if (!user) return;
      cacheMovies([movie]);

      await handleSwipeAction({
        action: 'later',
        userId: user.id,
        mediaType: 'movie',
        movieId: movie.id,
        title: movie.title,
      });

      setMoviesById((prev) => {
        const next = new Map(prev);
        next.set(movie.id, movie);
        return next;
      });
      setEntries((prev) => {
        if (prev.some((entry) => entry.media_id === movie.id)) return prev;
        return [
          {
            user_id: user.id,
            media_type: 'movie',
            media_id: movie.id,
            status: 'later',
          },
          ...prev,
        ];
      });
    },
    [user],
  );

  const removeMovie = useCallback(
    async (mediaId: number) => {
      if (!user) return;

      const { error: deleteError } = await supabase
        .from('entries')
        .delete()
        .eq('user_id', user.id)
        .eq('media_type', 'movie')
        .eq('media_id', mediaId);

      if (deleteError) {
        throw new Error(`Failed to remove movie: ${deleteError.message}`);
      }

      setEntries((prev) => prev.filter((entry) => entry.media_id !== mediaId));
    },
    [user],
  );

  const items = useMemo<WatchLaterItem[]>(
    () =>
      entries.map((entry) => ({
        mediaId: entry.media_id,
        movie: moviesById.get(entry.media_id) ?? null,
        friendUsernames: friendsByMediaId.get(entry.media_id) ?? [],
      })),
    [entries, moviesById, friendsByMediaId],
  );

  return {
    items,
    loading,
    refreshing,
    error,
    refresh: () => load('refresh'),
    reload: () => load('initial'),
    sync: () => load('silent'),
    addMovie,
    removeMovie,
  };
}
