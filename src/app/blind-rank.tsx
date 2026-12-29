import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Chip } from '../components/Chip';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import {
  fetchMoviesByIds,
  formatMovieSubtitle,
  getPosterUrl,
} from '../lib/tmdb';
import type { Rating } from '../types/database';
import type { Movie } from '../types/media';
import {
  colors,
  fonts,
  outline,
  radius,
  space,
  sticker,
  type,
} from '../theme';

const SLOT_COUNT = 5;

interface BlindMovie {
  rating: Rating;
  movie: Movie | null;
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function pickRandomFive(
  ratings: readonly Rating[],
  previousIds: ReadonlySet<number>,
): Rating[] {
  const fresh = ratings.filter((r) => !previousIds.has(r.media_id));
  const pool = fresh.length >= SLOT_COUNT ? [...fresh] : [...ratings];

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, SLOT_COUNT);
}

function evaluateBoard(slots: readonly (BlindMovie | null)[]): {
  correctPairs: number;
  totalPairs: number;
  headline: string;
} {
  let correctPairs = 0;
  let totalPairs = 0;

  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const upper = slots[i];
      const lower = slots[j];
      if (!upper || !lower) continue;
      totalPairs += 1;
      // Placing an equal-or-higher rated movie above a lower one counts as aligned.
      if (upper.rating.score >= lower.rating.score) {
        correctPairs += 1;
      }
    }
  }

  const ratio = totalPairs > 0 ? correctPairs / totalPairs : 0;
  let headline = 'Pure chaos!';
  if (ratio === 1) headline = 'Perfect intuition!';
  else if (ratio >= 0.8) headline = 'Spot-on taste!';
  else if (ratio >= 0.6) headline = 'Pretty close!';
  else if (ratio >= 0.4) headline = 'A little chaotic';

  return { correctPairs, totalPairs, headline };
}

export default function BlindRankScreen() {
  const { user } = useAuth();
  const [allRatings, setAllRatings] = useState<Rating[]>([]);
  const [queue, setQueue] = useState<BlindMovie[]>([]);
  const [drawIndex, setDrawIndex] = useState(0);
  const [slots, setSlots] = useState<(BlindMovie | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const lastRoundIdsRef = useRef<Set<number>>(new Set());

  const startRoundFromPool = useCallback(async (pool: readonly Rating[]) => {
    setLoading(true);
    setError(null);
    setDrawIndex(0);
    setSlots([null, null, null, null, null]);

    if (pool.length < SLOT_COUNT) {
      setQueue([]);
      setLoading(false);
      return;
    }

    try {
      const picked = pickRandomFive(pool, lastRoundIdsRef.current);
      lastRoundIdsRef.current = new Set(picked.map((r) => r.media_id));

      const hydrated = await fetchMoviesByIds(picked.map((r) => r.media_id));
      const blindQueue: BlindMovie[] = picked.map((rating) => ({
        rating,
        movie: hydrated.get(rating.media_id) ?? null,
      }));
      setQueue(blindQueue);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load Blind rank.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRatingsAndStart = useCallback(async () => {
    if (!user) return;
    setLoading(true);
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

      setAllRatings(rows);
      await startRoundFromPool(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load Blind rank.',
      );
      setLoading(false);
    }
  }, [user, startRoundFromPool]);

  useEffect(() => {
    void loadRatingsAndStart();
  }, [loadRatingsAndStart]);

  const isComplete = drawIndex >= SLOT_COUNT && queue.length === SLOT_COUNT;
  const currentItem = !isComplete ? queue[drawIndex] ?? null : null;
  const needsMoreRatings =
    !loading && !error && allRatings.length < SLOT_COUNT;

  const summary = useMemo(
    () => (isComplete ? evaluateBoard(slots) : null),
    [isComplete, slots],
  );

  const handlePlaceInSlot = (slotIndex: number) => {
    if (!currentItem || slots[slotIndex] !== null) return;

    const isLast = drawIndex === SLOT_COUNT - 1;
    void Haptics.impactAsync(
      isLast
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light,
    );

    setSlots((prev) => {
      const next = [...prev];
      next[slotIndex] = currentItem;
      return next;
    });
    setDrawIndex((prev) => prev + 1);
  };

  const currentPosterUrl = currentItem?.movie
    ? getPosterUrl(currentItem.movie.poster_path, 'w342')
    : null;
  const currentTitle =
    currentItem?.movie?.title ??
    (currentItem ? `Movie #${currentItem.rating.media_id}` : '');
  const currentSubtitle = currentItem?.movie
    ? formatMovieSubtitle(currentItem.movie)
    : '';

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Blind rank</Text>
        <Chip label="Close" onPress={() => router.back()} />
      </View>

      {loading ? (
        <View style={styles.statusCard}>
          <ActivityIndicator size="large" color={colors.cobalt} />
          <Text style={styles.statusBody}>Drawing 5 random movies...</Text>
        </View>
      ) : error ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Couldn't start Blind rank</Text>
          <Text style={styles.statusBody}>{error}</Text>
          <Chip
            label="Try again"
            variant="lime"
            onPress={() => void loadRatingsAndStart()}
          />
        </View>
      ) : needsMoreRatings ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Rate 5 movies first</Text>
          <Text style={styles.statusBody}>
            Blind rank draws 5 random movies you have already rated so you can rank them 1 to 5 without peeking ahead.
          </Text>
          <Chip
            label="Start Mix"
            variant="lime"
            onPress={() =>
              router.replace({
                pathname: '/swipe/[deck]',
                params: { deck: 'mix', title: 'Mix' },
              })
            }
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          {isComplete && summary ? (
            <View style={styles.revealCard}>
              <Text style={styles.revealTitle}>{summary.headline}</Text>
              <Text style={styles.revealBody}>
                {summary.correctPairs} of {summary.totalPairs} pairs lined up with your real scores.
              </Text>
            </View>
          ) : currentItem ? (
            <View style={styles.spotlightCard}>
              <View style={styles.spotlightPosterFrame}>
                {currentPosterUrl ? (
                  <Image
                    source={{ uri: currentPosterUrl }}
                    style={styles.posterImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.posterPlaceholder} />
                )}
              </View>

              <View style={styles.spotlightMeta}>
                <View style={styles.stepPill}>
                  <Text style={styles.stepPillText}>
                    Movie {drawIndex + 1} of {SLOT_COUNT}
                  </Text>
                </View>
                <Text style={styles.spotlightTitle} numberOfLines={2}>
                  {currentTitle}
                </Text>
                {currentSubtitle ? (
                  <Text style={styles.spotlightSubtitle} numberOfLines={1}>
                    {currentSubtitle}
                  </Text>
                ) : null}
                <Text style={styles.spotlightHint}>
                  Pick a slot below — no swaps!
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.slotsList}>
            {slots.map((placed, index) => {
              const rank = index + 1;
              const badgeStyle =
                rank === 1
                  ? styles.badgeFirst
                  : rank === SLOT_COUNT
                    ? styles.badgeLast
                    : styles.badgeMiddle;

              if (!placed) {
                return (
                  <Pressable
                    key={rank}
                    onPress={() => handlePlaceInSlot(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`Place ${currentTitle} in slot ${rank}`}
                    style={({ pressed }) => [
                      styles.emptySlot,
                      pressed && styles.slotPressed,
                    ]}
                  >
                    <View style={[styles.rankBadge, badgeStyle]}>
                      <Text style={styles.rankBadgeText}>#{rank}</Text>
                    </View>
                    <Text style={styles.emptySlotText}>
                      Tap to lock in at #{rank}
                    </Text>
                  </Pressable>
                );
              }

              const posterUrl = placed.movie
                ? getPosterUrl(placed.movie.poster_path, 'w342')
                : null;
              const title =
                placed.movie?.title ?? `Movie #${placed.rating.media_id}`;

              return (
                <View key={rank} style={styles.filledSlot}>
                  <View style={[styles.rankBadge, badgeStyle]}>
                    <Text style={styles.rankBadgeText}>#{rank}</Text>
                  </View>

                  <View style={styles.miniPosterFrame}>
                    {posterUrl ? (
                      <Image
                        source={{ uri: posterUrl }}
                        style={styles.posterImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.posterPlaceholder} />
                    )}
                  </View>

                  <Text style={styles.filledTitle} numberOfLines={1}>
                    {title}
                  </Text>

                  {isComplete ? (
                    <Text style={styles.revealedScore}>
                      {formatScore(placed.rating.score)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          {isComplete ? (
            <View style={styles.doneRow}>
              <Chip
                label="Play again"
                variant="lime"
                onPress={() => void startRoundFromPool(allRatings)}
                style={styles.flexChip}
              />
              <Chip
                label="Back home"
                onPress={() => router.back()}
                style={styles.flexChip}
              />
            </View>
          ) : null}
        </ScrollView>
      )}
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
  body: {
    gap: space.md,
    paddingBottom: space.xl,
  },
  spotlightCard: {
    ...sticker,
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
  },
  spotlightPosterFrame: {
    ...outline,
    width: 78,
    height: 112,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.cobalt,
  },
  spotlightMeta: {
    flex: 1,
    justifyContent: 'center',
    gap: space.xs,
  },
  stepPill: {
    ...outline,
    alignSelf: 'flex-start',
    backgroundColor: colors.lime,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  stepPillText: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
  spotlightTitle: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  spotlightSubtitle: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  spotlightHint: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.cobalt,
  },
  revealCard: {
    ...sticker,
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.xs,
  },
  revealTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  revealBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  slotsList: {
    gap: space.sm,
  },
  emptySlot: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderStyle: 'dashed',
    padding: space.md,
    minHeight: 62,
    gap: space.md,
  },
  slotPressed: {
    backgroundColor: colors.lime,
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  emptySlotText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: `${colors.ink}99`,
  },
  filledSlot: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 62,
    gap: space.sm,
  },
  rankBadge: {
    ...outline,
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeFirst: {
    backgroundColor: colors.lime,
  },
  badgeMiddle: {
    backgroundColor: colors.bg,
  },
  badgeLast: {
    backgroundColor: colors.tangerine,
  },
  rankBadgeText: {
    fontFamily: fonts.display,
    fontSize: type.small,
    color: colors.ink,
  },
  miniPosterFrame: {
    ...outline,
    width: 34,
    height: 46,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.cobalt,
  },
  posterImage: {
    width: '100%',
    height: '100%',
  },
  posterPlaceholder: {
    flex: 1,
    backgroundColor: colors.cobalt,
  },
  filledTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.ink,
  },
  revealedScore: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.cobalt,
    fontVariant: ['tabular-nums'],
  },
  doneRow: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.xs,
  },
  flexChip: {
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
});
