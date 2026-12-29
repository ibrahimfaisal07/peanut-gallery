import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useSharedValue } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Chip } from '../../components/Chip';
import {
  SwipeCard,
  type SwipeCardHandle,
  type SwipeDirection,
} from '../../components/SwipeCard';
import { useAuth } from '../../hooks/useAuth';
import { fetchExcludedMovieIds } from '../../lib/decks';
import { handleSwipeAction } from '../../lib/swipeActions';
import {
  fetchDeckPage,
  fetchMixPage,
  formatMovieSubtitle,
  getPosterUrl,
} from '../../lib/tmdb';
import { colors, fonts, radius, space, sticker, type } from '../../theme';

interface DeckMovie {
  id: string;
  title: string;
  subtitle: string;
  posterUrl: string | null;
  friendsSeenCount: number;
  voteAverage?: number;
  voteCount: number;
  overview?: string;
}

const MIX_MAX_PAGE = 25;
const TARGET_BATCH_SIZE = 20;
const MAX_PAGES_PER_LOAD = 5;

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatDeckTitle(rawDeck: string | undefined): string {
  const cleaned = (rawDeck ?? 'mix').replace(/[-_]+/g, ' ').trim();
  if (!cleaned) return 'Mix';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

async function loadDeck(
  deck: string,
  userId: string,
  startPage: number,
  alreadySkippedIds: ReadonlySet<number>,
): Promise<{ movies: DeckMovie[]; nextPage: number; exhausted: boolean }> {
  const excludedIds = await fetchExcludedMovieIds(userId);
  const collected: DeckMovie[] = [];
  const batchSeenIds = new Set<number>();

  let page = startPage;
  let pagesFetched = 0;
  let exhausted = false;

  while (collected.length < TARGET_BATCH_SIZE && pagesFetched < MAX_PAGES_PER_LOAD) {
    const pageToFetch =
      deck === 'mix' ? Math.floor(Math.random() * MIX_MAX_PAGE) + 1 : page;

    const response =
      deck === 'mix'
        ? await fetchMixPage(pageToFetch)
        : await fetchDeckPage(deck, pageToFetch);

    pagesFetched += 1;

    const items = deck === 'mix' ? shuffle(response.results) : response.results;
    for (const movie of items) {
      if (excludedIds.has(movie.id)) continue;
      if (alreadySkippedIds.has(movie.id)) continue;
      if (batchSeenIds.has(movie.id)) continue;

      batchSeenIds.add(movie.id);
      collected.push({
        id: String(movie.id),
        title: movie.title,
        subtitle: formatMovieSubtitle(movie),
        posterUrl: getPosterUrl(movie.poster_path),
        friendsSeenCount: 0,
        voteAverage: movie.vote_average,
        voteCount: movie.vote_count,
        overview: movie.overview,
      });

      if (collected.length >= TARGET_BATCH_SIZE) break;
    }

    if (deck !== 'mix') {
      if (page >= response.total_pages || response.results.length === 0) {
        exhausted = true;
        break;
      }
      page += 1;
    }
  }

  return { movies: collected, nextPage: page, exhausted };
}

export default function SwipeScreen() {
  const { user } = useAuth();
  const { deck, title } = useLocalSearchParams<{
    deck?: string;
    title?: string;
  }>();
  const deckKey = (deck ?? 'mix').toLowerCase();
  const deckTitle = title?.trim() ? title : formatDeckTitle(deck);

  const [movies, setMovies] = useState<DeckMovie[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);

  const nextPageRef = useRef(1);
  const sessionHandledIdsRef = useRef<Set<number>>(new Set());
  const topCardRef = useRef<SwipeCardHandle>(null);
  const dragProgress = useSharedValue(0);

  // Reset pagination whenever switching to a different deck.
  useEffect(() => {
    nextPageRef.current = 1;
    sessionHandledIdsRef.current = new Set();
  }, [deckKey]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await loadDeck(
          deckKey,
          user.id,
          nextPageRef.current,
          sessionHandledIdsRef.current,
        );
        if (cancelled) return;
        nextPageRef.current = result.nextPage;
        setExhausted(result.exhausted);
        dragProgress.value = 0;
        setMovies(result.movies);
        setCurrentIndex(0);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Could not load deck';
        setError(message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [deckKey, reloadToken, user, dragProgress]);

  const currentMovie = movies[currentIndex];
  const nextMovie = movies[currentIndex + 1];

  const handleSwipe = useCallback(
    (direction: SwipeDirection) => {
      const swipedMovie = movies[currentIndex];
      dragProgress.value = 0;
      setCurrentIndex((prev) => prev + 1);

      if (!swipedMovie) return;

      const movieId = Number(swipedMovie.id);
      if (direction !== 'havent' && Number.isInteger(movieId)) {
        sessionHandledIdsRef.current.add(movieId);
      }

      if (direction === 'seen') {
        router.push({
          pathname: '/rate/[id]',
          params: {
            id: swipedMovie.id,
            title: swipedMovie.title,
            ...(swipedMovie.posterUrl ? { posterUrl: swipedMovie.posterUrl } : {}),
          },
        });
        return;
      }

      if (!user || !Number.isInteger(movieId)) return;

      void handleSwipeAction({
        action: direction,
        userId: user.id,
        mediaType: 'movie',
        movieId,
        title: swipedMovie.title,
      });
    },
    [movies, currentIndex, dragProgress, user],
  );

  const handleUndo = () => {
    if (currentIndex <= 0) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const restored = movies[currentIndex - 1];
    if (restored) {
      sessionHandledIdsRef.current.delete(Number(restored.id));
    }
    dragProgress.value = 0;
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  const handleReload = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (exhausted) {
      nextPageRef.current = 1;
    }
    setReloadToken((prev) => prev + 1);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {deckTitle}
        </Text>
        <Chip
          label="Undo"
          onPress={handleUndo}
          disabled={loading || currentIndex === 0}
        />
      </View>

      <View style={styles.cardArea}>
        {loading ? (
          <View style={styles.statusCard}>
            <ActivityIndicator size="large" color={colors.cobalt} />
            <Text style={styles.statusBody}>Loading deck...</Text>
          </View>
        ) : error ? (
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>Couldn't load deck</Text>
            <Text style={styles.statusBody}>{error}</Text>
            <Chip
              label="Try again"
              variant="lime"
              onPress={handleReload}
            />
          </View>
        ) : (
          <>
            {nextMovie ? (
              <SwipeCard
                key={nextMovie.id}
                title={nextMovie.title}
                subtitle={nextMovie.subtitle}
                posterUrl={nextMovie.posterUrl}
                friendsSeenCount={nextMovie.friendsSeenCount}
                voteAverage={nextMovie.voteAverage}
                voteCount={nextMovie.voteCount}
                overview={nextMovie.overview}
                isTop={false}
                dragProgress={dragProgress}
              />
            ) : null}

            {currentMovie ? (
              <SwipeCard
                key={currentMovie.id}
                ref={topCardRef}
                title={currentMovie.title}
                subtitle={currentMovie.subtitle}
                posterUrl={currentMovie.posterUrl}
                friendsSeenCount={currentMovie.friendsSeenCount}
                voteAverage={currentMovie.voteAverage}
                voteCount={currentMovie.voteCount}
                overview={currentMovie.overview}
                isTop
                dragProgress={dragProgress}
                onSwipe={handleSwipe}
              />
            ) : (
              <View style={styles.statusCard}>
                <Text style={styles.statusTitle}>
                  {exhausted ? 'All caught up' : 'Batch finished'}
                </Text>
                <Text style={styles.statusBody}>
                  {exhausted
                    ? 'You have seen or saved every movie in this deck. Any movies marked Haven\'t can still come back if you check again.'
                    : 'Ready for another batch of unseen movies?'}
                </Text>
                <Chip
                  label={exhausted ? 'Check again' : 'Load more'}
                  variant="lime"
                  onPress={handleReload}
                />
              </View>
            )}
          </>
        )}
      </View>

      <View style={styles.actions}>
        <Chip
          label="← Haven't"
          variant="tangerine"
          disabled={loading || !currentMovie}
          onPress={() => topCardRef.current?.swipe('havent')}
        />
        <Chip
          label="↑ Later"
          variant="default"
          disabled={loading || !currentMovie}
          onPress={() => topCardRef.current?.swipe('later')}
        />
        <Chip
          label="Seen →"
          variant="lime"
          disabled={loading || !currentMovie}
          onPress={() => topCardRef.current?.swipe('seen')}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  headerTitle: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  cardArea: {
    flex: 1,
  },
  statusCard: {
    ...sticker,
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  statusTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
    textAlign: 'center',
  },
  statusBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingBottom: space.sm,
  },
});
