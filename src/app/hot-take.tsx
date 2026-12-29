import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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

const ROUND_COUNT = 5;
const HYDRATE_POOL_SIZE = 30;
const AGREE_BAND = 1.0;

type TakeGuess = 'higher' | 'same' | 'lower';

interface HotTakeRound {
  rating: Rating;
  movie: Movie;
  crowdScore: number;
  diff: number; // userScore - crowdScore
  answer: TakeGuess;
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function formatDiff(diff: number): string {
  const rounded = Math.round(diff * 10) / 10;
  if (rounded > 0) return `+${rounded.toFixed(1)}`;
  return rounded.toFixed(1);
}

function getCorrectTake(diff: number): TakeGuess {
  if (diff > AGREE_BAND) return 'higher';
  if (diff < -AGREE_BAND) return 'lower';
  return 'same';
}

function getSpiceLabel(diff: number): string {
  const abs = Math.abs(diff);
  if (abs >= 2.5) return 'Scorching hot take';
  if (abs >= 1.5) return 'Certified hot take';
  if (abs > AGREE_BAND) return 'Mild take';
  return 'Cold take — crowd agrees';
}

function getAnswerExplanation(answer: TakeGuess): string {
  if (answer === 'higher') return 'You loved it more than the crowd';
  if (answer === 'lower') return 'You were harsher than the crowd';
  return 'You and the crowd basically agree';
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickBalancedRounds(
  candidates: readonly HotTakeRound[],
  count: number,
): HotTakeRound[] {
  const spicy = candidates
    .filter((c) => c.answer !== 'same')
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const agrees = shuffle(candidates.filter((c) => c.answer === 'same'));

  // Mix top spicy disagreements with some crowd-agree picks so every round stays unpredictable.
  const spicySample = shuffle(spicy.slice(0, 12)).slice(0, 3);
  const picked: HotTakeRound[] = [...spicySample];
  const pickedIds = new Set(picked.map((item) => item.movie.id));

  for (const item of agrees) {
    if (picked.length >= count) break;
    if (pickedIds.has(item.movie.id)) continue;
    picked.push(item);
    pickedIds.add(item.movie.id);
  }

  for (const item of shuffle(candidates)) {
    if (picked.length >= count) break;
    if (pickedIds.has(item.movie.id)) continue;
    picked.push(item);
    pickedIds.add(item.movie.id);
  }

  return shuffle(picked);
}

export default function HotTakeScreen() {
  const { user } = useAuth();
  const [allRatings, setAllRatings] = useState<Rating[]>([]);
  const [rounds, setRounds] = useState<HotTakeRound[]>([]);
  const [roundIndex, setRoundIndex] = useState(0);
  const [selectedGuess, setSelectedGuess] = useState<TakeGuess | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const lastRoundIdsRef = useRef<Set<number>>(new Set());

  const startSessionFromPool = useCallback(async (pool: readonly Rating[]) => {
    setLoading(true);
    setError(null);
    setRoundIndex(0);
    setSelectedGuess(null);
    setCorrectCount(0);

    if (pool.length === 0) {
      setRounds([]);
      setLoading(false);
      return;
    }

    try {
      const fresh = pool.filter((r) => !lastRoundIdsRef.current.has(r.media_id));
      const source = fresh.length >= ROUND_COUNT ? fresh : pool;
      const sample = shuffle(source).slice(0, HYDRATE_POOL_SIZE);

      const hydrated = await fetchMoviesByIds(sample.map((r) => r.media_id));

      const candidates: HotTakeRound[] = [];
      for (const rating of sample) {
        const movie = hydrated.get(rating.media_id);
        if (!movie) continue;
        const crowd =
          typeof movie.vote_average === 'number' && movie.vote_average > 0
            ? Math.round(movie.vote_average * 10) / 10
            : null;
        if (crowd === null) continue;

        const diff = Math.round((rating.score - crowd) * 10) / 10;
        candidates.push({
          rating,
          movie,
          crowdScore: crowd,
          diff,
          answer: getCorrectTake(diff),
        });
      }

      const selected = pickBalancedRounds(
        candidates,
        Math.min(ROUND_COUNT, candidates.length),
      );
      lastRoundIdsRef.current = new Set(selected.map((r) => r.movie.id));
      setRounds(selected);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load Hot take.',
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
      await startSessionFromPool(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load Hot take.',
      );
      setLoading(false);
    }
  }, [user, startSessionFromPool]);

  useEffect(() => {
    void loadRatingsAndStart();
  }, [loadRatingsAndStart]);

  const currentRound = rounds[roundIndex] ?? null;
  const isFinished = !loading && !error && rounds.length > 0 && !currentRound;
  const needsRatings = !loading && !error && allRatings.length === 0;
  const missingCrowdScores =
    !loading && !error && allRatings.length > 0 && rounds.length === 0;

  const hottestTake = useMemo(() => {
    if (rounds.length === 0) return null;
    return rounds.reduce((best, item) =>
      Math.abs(item.diff) > Math.abs(best.diff) ? item : best,
    );
  }, [rounds]);

  const handleGuess = (guess: TakeGuess) => {
    if (!currentRound || selectedGuess !== null) return;
    const isRight = guess === currentRound.answer;
    setSelectedGuess(guess);
    if (isRight) {
      setCorrectCount((prev) => prev + 1);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      void Haptics.selectionAsync();
    }
  };

  const handleNext = () => {
    void Haptics.selectionAsync();
    setSelectedGuess(null);
    setRoundIndex((prev) => prev + 1);
  };

  const handleBackDown = (round: HotTakeRound) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const posterUrl = getPosterUrl(round.movie.poster_path, 'w500');
    router.push({
      pathname: '/rate/[id]',
      params: {
        id: String(round.movie.id),
        title: round.movie.title,
        initialScore: String(round.rating.score),
        ...(posterUrl ? { posterUrl } : {}),
      },
    });
  };

  const getSummaryHeadline = () => {
    const ratio = rounds.length > 0 ? correctCount / rounds.length : 0;
    if (ratio >= 0.8) return 'Dead-on taste radar';
    if (ratio >= 0.6) return 'Pretty self-aware';
    if (ratio >= 0.4) return 'Full of surprises';
    return 'Blissfully unbothered';
  };

  const posterUrl = currentRound
    ? getPosterUrl(currentRound.movie.poster_path, 'w500')
    : null;
  const hottestPosterUrl = hottestTake
    ? getPosterUrl(hottestTake.movie.poster_path, 'w342')
    : null;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Hot take</Text>
        <Chip label="Close" onPress={() => router.back()} />
      </View>

      {loading ? (
        <View style={styles.statusCard}>
          <ActivityIndicator size="large" color={colors.cobalt} />
          <Text style={styles.statusBody}>Checking your spiciest takes...</Text>
        </View>
      ) : error ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Couldn't load Hot take</Text>
          <Text style={styles.statusBody}>{error}</Text>
          <Chip
            label="Try again"
            variant="lime"
            onPress={() => void loadRatingsAndStart()}
          />
        </View>
      ) : needsRatings ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Rate a few movies first</Text>
          <Text style={styles.statusBody}>
            Hot take compares your scores against the rest of the world on TMDB.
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
      ) : missingCrowdScores ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Redeploy TMDB function</Text>
          <Text style={styles.statusBody}>
            TMDB crowd scores are not returned yet — redeploy your tmdb Edge Function and tap Try again.
          </Text>
          <Chip
            label="Try again"
            variant="lime"
            onPress={() => void loadRatingsAndStart()}
          />
        </View>
      ) : isFinished ? (
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.summaryCard}>
            <Text style={styles.summaryScore}>
              {correctCount} / {rounds.length}
            </Text>
            <Text style={styles.summaryTitle}>{getSummaryHeadline()}</Text>
            <Text style={styles.summaryBody}>
              You correctly called {correctCount} of {rounds.length} crowd comparisons.
            </Text>
          </View>

          {hottestTake ? (
            <View style={styles.hottestCard}>
              <View style={styles.spicePill}>
                <Text style={styles.spicePillText}>
                  Hottest take · {formatDiff(hottestTake.diff)}
                </Text>
              </View>

              <View style={styles.hottestRow}>
                <View style={styles.hottestPoster}>
                  {hottestPosterUrl ? (
                    <Image
                      source={{ uri: hottestPosterUrl }}
                      style={styles.posterImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.posterPlaceholder} />
                  )}
                </View>

                <View style={styles.hottestMeta}>
                  <Text style={styles.hottestMovieTitle} numberOfLines={2}>
                    {hottestTake.movie.title}
                  </Text>
                  <Text style={styles.hottestStats}>
                    You: {formatScore(hottestTake.rating.score)} · TMDB:{' '}
                    {hottestTake.crowdScore.toFixed(1)}
                  </Text>
                  <Text style={styles.hottestSub}>
                    {getSpiceLabel(hottestTake.diff)}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          <View style={styles.actionRow}>
            <Chip
              label="Play again"
              variant="lime"
              onPress={() => void startSessionFromPool(allRatings)}
              style={styles.flexChip}
            />
            <Chip
              label="Back home"
              onPress={() => router.back()}
              style={styles.flexChip}
            />
          </View>
        </ScrollView>
      ) : currentRound ? (
        <ScrollView
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.movieCard}>
            <View style={styles.posterFrame}>
              {posterUrl ? (
                <Image
                  source={{ uri: posterUrl }}
                  style={styles.posterImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.posterPlaceholder} />
              )}
              <View style={styles.userScoreBadge}>
                <Text style={styles.userScoreBadgeText}>
                  You gave it {formatScore(currentRound.rating.score)}
                </Text>
              </View>
            </View>

            <View style={styles.movieMeta}>
              <Text style={styles.movieTitle} numberOfLines={2}>
                {currentRound.movie.title}
              </Text>
              <Text style={styles.movieSubtitle} numberOfLines={1}>
                {formatMovieSubtitle(currentRound.movie)}
              </Text>
            </View>
          </View>

          {selectedGuess === null ? (
            <View style={styles.guessSection}>
              <Text style={styles.prompt}>
                How does your score compare to the crowd?
              </Text>
              <Chip
                label="I loved it more"
                variant="tangerine"
                onPress={() => handleGuess('higher')}
                style={styles.fullWidthChip}
              />
              <Chip
                label="Crowd agrees (±1.0)"
                variant="default"
                onPress={() => handleGuess('same')}
                style={styles.fullWidthChip}
              />
              <Chip
                label="I was harsher"
                variant="cobalt"
                onPress={() => handleGuess('lower')}
                style={styles.fullWidthChip}
              />
            </View>
          ) : (
            <View style={styles.revealSection}>
              <View
                style={[
                  styles.verdictBanner,
                  selectedGuess === currentRound.answer
                    ? styles.verdictCorrect
                    : styles.verdictWrong,
                ]}
              >
                <Text style={styles.verdictHeadline}>
                  {selectedGuess === currentRound.answer
                    ? 'Nailed it!'
                    : 'Plot twist!'}
                </Text>
                <Text style={styles.verdictSub}>
                  {getAnswerExplanation(currentRound.answer)}
                </Text>
              </View>

              <View style={styles.compareCard}>
                <View style={styles.compareCol}>
                  <Text style={styles.compareLabel}>Your score</Text>
                  <Text style={styles.compareValue}>
                    {formatScore(currentRound.rating.score)}
                  </Text>
                </View>

                <View style={styles.compareDivider} />

                <View style={styles.compareCol}>
                  <Text style={styles.compareLabel}>TMDB crowd</Text>
                  <Text style={styles.compareValue}>
                    {currentRound.crowdScore.toFixed(1)}
                  </Text>
                </View>

                <View style={styles.compareDivider} />

                <View style={styles.compareCol}>
                  <Text style={styles.compareLabel}>Gap</Text>
                  <Text style={styles.compareGap}>
                    {formatDiff(currentRound.diff)}
                  </Text>
                </View>
              </View>

              <Text style={styles.spiceLine}>
                {getSpiceLabel(currentRound.diff)}
              </Text>

              <View style={styles.actionRow}>
                <Chip
                  label="Back down"
                  onPress={() => handleBackDown(currentRound)}
                  style={styles.flexChip}
                />
                <Chip
                  label={
                    roundIndex + 1 >= rounds.length
                      ? 'See results →'
                      : 'Stand by it →'
                  }
                  variant="lime"
                  onPress={handleNext}
                  style={styles.flexChip}
                />
              </View>
            </View>
          )}

          <Text style={styles.roundCounter}>
            Round {roundIndex + 1} of {rounds.length}
          </Text>
        </ScrollView>
      ) : null}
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
  movieCard: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  posterFrame: {
    ...outline,
    height: 220,
    borderRadius: radius.md,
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
  userScoreBadge: {
    ...sticker,
    position: 'absolute',
    bottom: space.sm,
    left: space.sm,
    backgroundColor: colors.lime,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  userScoreBadgeText: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
  movieMeta: {
    gap: space.xs,
  },
  movieTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  movieSubtitle: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  guessSection: {
    gap: space.sm,
  },
  prompt: {
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'center',
  },
  revealSection: {
    gap: space.sm,
  },
  verdictBanner: {
    ...sticker,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.xs,
  },
  verdictCorrect: {
    backgroundColor: colors.lime,
  },
  verdictWrong: {
    backgroundColor: colors.tangerine,
  },
  verdictHeadline: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  verdictSub: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  compareCard: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
  },
  compareCol: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
  },
  compareDivider: {
    width: 2,
    height: 36,
    backgroundColor: colors.ink,
  },
  compareLabel: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  compareValue: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.cobalt,
    fontVariant: ['tabular-nums'],
  },
  compareGap: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.tangerine,
    fontVariant: ['tabular-nums'],
  },
  spiceLine: {
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'center',
  },
  roundCounter: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
    textAlign: 'center',
  },
  summaryCard: {
    ...sticker,
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.lg,
    alignItems: 'center',
    gap: space.xs,
  },
  summaryScore: {
    fontFamily: fonts.display,
    fontSize: type.stat,
    color: colors.cobalt,
  },
  summaryTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
    textAlign: 'center',
  },
  summaryBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'center',
  },
  hottestCard: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
  },
  spicePill: {
    ...outline,
    alignSelf: 'flex-start',
    backgroundColor: colors.tangerine,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  spicePillText: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
  hottestRow: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
  },
  hottestPoster: {
    ...outline,
    width: 68,
    height: 98,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.cobalt,
  },
  hottestMeta: {
    flex: 1,
    gap: space.xs,
  },
  hottestMovieTitle: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  hottestStats: {
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.cobalt,
  },
  hottestSub: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  actionRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  flexChip: {
    flex: 1,
  },
  fullWidthChip: {
    width: '100%',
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
