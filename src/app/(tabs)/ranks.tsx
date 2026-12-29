import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Chip } from '../../components/Chip';
import { ListRow } from '../../components/ListRow';
import { useRatings } from '../../hooks/useRatings';
import {
  fetchAllDecks,
  fetchDeckMovieIdSet,
  matchesLocalDeckFilter,
} from '../../lib/decks';
import type { RankMode } from '../../lib/elo';
import { getPosterUrl, getPrimaryGenre } from '../../lib/tmdb';
import type { Deck } from '../../types/database';
import { colors, fonts, radius, space, sticker, type } from '../../theme';

export default function RanksScreen() {
  const [rankMode, setRankMode] = useState<RankMode>('score-banded');
  const {
    items,
    allRatings,
    hasMore,
    remainingCount,
    loading,
    loadingMore,
    refreshing,
    error,
    loadMore,
    refresh,
    reload,
    sync,
  } = useRatings(rankMode);

  const [decks, setDecks] = useState<Deck[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('all');
  const [activeDeckIds, setActiveDeckIds] = useState<Set<number> | null>(null);
  const [filteringDeck, setFilteringDeck] = useState(false);

  // Load curated + official TMDB genre decks for the category chip strip.
  useEffect(() => {
    let active = true;
    const loadDecks = async () => {
      try {
        const loaded = await fetchAllDecks();
        if (active) {
          setDecks(loaded.filter((deck) => deck.slug !== 'mix'));
        }
      } catch {
        // Non-blocking: Rankings still works with "All".
      }
    };
    void loadDecks();
    return () => {
      active = false;
    };
  }, []);

  // Refresh rankings silently whenever returning from the Rate modal or Swipe tab.
  useFocusEffect(
    useCallback(() => {
      void sync();
    }, [sync]),
  );

  const selectedDeck = useMemo(
    () => decks.find((deck) => deck.slug === selectedSlug) ?? null,
    [decks, selectedSlug],
  );

  // When a deck needs TMDB membership lookup (franchises, studios, directors, actors), load its IDs.
  useEffect(() => {
    if (!selectedDeck) {
      setActiveDeckIds(null);
      setFilteringDeck(false);
      return;
    }

    // Check if the deck can be matched locally without a TMDB call.
    const sampleMovie = items.find((item) => item.movie !== null)?.movie;
    if (sampleMovie && matchesLocalDeckFilter(selectedDeck, sampleMovie) !== null) {
      setActiveDeckIds(null);
      setFilteringDeck(false);
      return;
    }

    let cancelled = false;
    setFilteringDeck(true);

    const loadIds = async () => {
      try {
        const ids = await fetchDeckMovieIdSet(selectedDeck.slug);
        if (!cancelled) {
          setActiveDeckIds(ids);
        }
      } catch {
        if (!cancelled) {
          setActiveDeckIds(new Set());
        }
      } finally {
        if (!cancelled) {
          setFilteringDeck(false);
        }
      }
    };

    void loadIds();
    return () => {
      cancelled = true;
    };
  }, [selectedDeck, items]);

  const filteredItems = useMemo(() => {
    if (!selectedDeck) return items;

    return items.filter(({ rating, movie }) => {
      if (movie) {
        const localMatch = matchesLocalDeckFilter(selectedDeck, movie);
        if (localMatch !== null) return localMatch;
      }
      if (activeDeckIds) {
        return activeDeckIds.has(rating.media_id);
      }
      return false;
    });
  }, [items, selectedDeck, activeDeckIds]);

  const toggleRankMode = () => {
    void Haptics.selectionAsync();
    setRankMode((prev) => (prev === 'score-banded' ? 'pure-elo' : 'score-banded'));
  };

  const handleTierFaceOff = (score: number) => {
    const scoreLabel = Number.isInteger(score) ? String(score) : score.toFixed(1);
    const sameScoreCount = allRatings.filter((row) => row.score === score).length;

    if (sameScoreCount < 2) {
      Alert.alert(
        'Nothing to face off',
        `You only have 1 movie rated ${scoreLabel} so far.`,
      );
      return;
    }

    router.push({
      pathname: '/face-off',
      params: { score: String(score) },
    });
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.cobalt}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Your ranks</Text>
          <Chip
            label={rankMode === 'score-banded' ? 'By score' : 'By Elo'}
            onPress={toggleRankMode}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <Chip
            label="All"
            selected={selectedSlug === 'all'}
            onPress={() => {
              void Haptics.selectionAsync();
              setSelectedSlug('all');
            }}
          />
          {decks.map((deck) => (
            <Chip
              key={deck.slug}
              label={deck.title}
              selected={selectedSlug === deck.slug}
              onPress={() => {
                void Haptics.selectionAsync();
                setSelectedSlug(deck.slug);
              }}
            />
          ))}
        </ScrollView>

        {loading || filteringDeck ? (
          <View style={styles.statusCard}>
            <ActivityIndicator size="large" color={colors.cobalt} />
            <Text style={styles.statusBody}>
              {filteringDeck ? 'Filtering deck...' : 'Loading your ranks...'}
            </Text>
          </View>
        ) : error ? (
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>Couldn't load ranks</Text>
            <Text style={styles.statusBody}>{error}</Text>
            <Chip label="Try again" variant="lime" onPress={() => void reload()} />
          </View>
        ) : filteredItems.length === 0 ? (
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>
              {selectedDeck ? `No ${selectedDeck.title} movies yet` : 'No ratings yet'}
            </Text>
            <Text style={styles.statusBody}>
              {selectedDeck
                ? `Swipe right on movies in ${selectedDeck.title} to rank them here.`
                : 'Swipe right on movies you have seen to build your ranked list.'}
            </Text>
            <Chip
              label={selectedDeck ? `Open ${selectedDeck.title}` : 'Start Mix'}
              variant="lime"
              onPress={() =>
                router.push({
                  pathname: '/swipe/[deck]',
                  params: {
                    deck: selectedDeck?.slug ?? 'mix',
                    title: selectedDeck?.title ?? 'Mix',
                  },
                })
              }
            />
          </View>
        ) : (
          <>
            <View style={styles.list}>
              {filteredItems.map(({ rating, movie }, index) => {
                const title = movie?.title ?? `Movie #${rating.media_id}`;
                const genre = movie ? getPrimaryGenre(movie) : null;
                const posterUrl = movie
                  ? getPosterUrl(movie.poster_path, 'w342')
                  : null;

                return (
                  <ListRow
                    key={`${rating.media_type}-${rating.media_id}`}
                    rank={index + 1}
                    title={title}
                    subtitle={genre}
                    posterUrl={posterUrl}
                    score={rating.score}
                    onPress={() =>
                      router.push({
                        pathname: '/rate/[id]',
                        params: {
                          id: String(rating.media_id),
                          title,
                          initialScore: String(rating.score),
                          ...(posterUrl ? { posterUrl } : {}),
                        },
                      })
                    }
                    onLongPress={() => handleTierFaceOff(rating.score)}
                  />
                );
              })}
            </View>

            {hasMore ? (
              <Chip
                label={
                  loadingMore
                    ? 'Loading more...'
                    : `Load more (${remainingCount} left)`
                }
                variant="lime"
                disabled={loadingMore}
                onPress={() => {
                  void Haptics.selectionAsync();
                  void loadMore();
                }}
                style={styles.loadMoreButton}
              />
            ) : null}

            <Text style={styles.hint}>
              Tap to re-rate · Hold to face off all movies with that score.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xl,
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
  filterRow: {
    gap: space.sm,
    paddingVertical: space.xs,
    paddingRight: space.md,
  },
  list: {
    gap: space.md,
  },
  loadMoreButton: {
    width: '100%',
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
    textAlign: 'center',
  },
  statusCard: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  statusTitle: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
    textAlign: 'center',
  },
  statusBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'center',
  },
});
