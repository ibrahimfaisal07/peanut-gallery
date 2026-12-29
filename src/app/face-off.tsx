import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Chip } from '../components/Chip';
import { useAuth } from '../hooks/useAuth';
import { updateElo, type MatchOutcome } from '../lib/elo';
import { supabase } from '../lib/supabase';
import { fetchMoviesByIds, getPosterUrl } from '../lib/tmdb';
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

const MAX_ROUNDS = 5;
const MAX_TIER_ROUNDS = 10;

interface MatchupPair {
  aId: number;
  bId: number;
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function getPromptText(scoreA: number, scoreB: number): string {
  if (scoreA === scoreB) {
    const label = formatScore(scoreA);
    const article = label.startsWith('8') ? 'an' : 'a';
    return `Both got ${article} ${label}. Which one wins?`;
  }
  return `${formatScore(scoreA)} vs ${formatScore(scoreB)}. Which one wins?`;
}

/**
 * Generates up to `maxRounds` unique close matchups, prioritizing exact score ties
 * with the tightest Elo gap first, then ±0.5 neighbors, then closest Elo pairs.
 */
function buildMatchups(
  ratings: readonly Rating[],
  maxRounds: number,
): MatchupPair[] {
  interface Candidate {
    aId: number;
    bId: number;
    scoreGap: number;
    eloGap: number;
    tieBreaker: number;
  }

  const candidates: Candidate[] = [];
  for (let i = 0; i < ratings.length; i += 1) {
    for (let j = i + 1; j < ratings.length; j += 1) {
      const a = ratings[i];
      const b = ratings[j];
      const swap = Math.random() < 0.5;
      candidates.push({
        aId: swap ? b.media_id : a.media_id,
        bId: swap ? a.media_id : b.media_id,
        scoreGap: Math.abs(a.score - b.score),
        eloGap: Math.abs(a.elo - b.elo),
        tieBreaker: Math.random(),
      });
    }
  }

  candidates.sort((x, y) => {
    const xTier = x.scoreGap === 0 ? 0 : x.scoreGap <= 0.5 ? 1 : 2;
    const yTier = y.scoreGap === 0 ? 0 : y.scoreGap <= 0.5 ? 1 : 2;
    if (xTier !== yTier) return xTier - yTier;
    if (Math.abs(x.eloGap - y.eloGap) > 25) return x.eloGap - y.eloGap;
    return x.tieBreaker - y.tieBreaker;
  });

  // Prefer spreading movies across rounds so the same movie doesn't repeat back-to-back.
  const picked: MatchupPair[] = [];
  const usedCounts = new Map<number, number>();
  const remaining = [...candidates];

  while (picked.length < maxRounds && remaining.length > 0) {
    let bestIdx = 0;
    let bestUseScore = Infinity;

    const searchLimit = Math.min(remaining.length, 15);
    for (let i = 0; i < searchLimit; i += 1) {
      const c = remaining[i];
      const uses = (usedCounts.get(c.aId) ?? 0) + (usedCounts.get(c.bId) ?? 0);
      if (uses < bestUseScore) {
        bestUseScore = uses;
        bestIdx = i;
        if (uses === 0) break;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    picked.push({ aId: chosen.aId, bId: chosen.bId });
    usedCounts.set(chosen.aId, (usedCounts.get(chosen.aId) ?? 0) + 1);
    usedCounts.set(chosen.bId, (usedCounts.get(chosen.bId) ?? 0) + 1);
  }

  return picked;
}

export default function FaceOffScreen() {
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const { score: scoreParam } = useLocalSearchParams<{ score?: string }>();
  const parsedScore = scoreParam !== undefined ? Number(scoreParam) : NaN;
  const targetScore =
    Number.isFinite(parsedScore) && parsedScore >= 1 && parsedScore <= 10
      ? parsedScore
      : null;

  const [ratingsById, setRatingsById] = useState<Map<number, Rating>>(
    new Map(),
  );
  const [moviesById, setMoviesById] = useState<Map<number, Movie>>(new Map());
  const [matchups, setMatchups] = useState<MatchupPair[]>([]);
  const [roundIndex, setRoundIndex] = useState(0);
  const [completedVotes, setCompletedVotes] = useState(0);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    setPickedId(null);
    setRoundIndex(0);
    setCompletedVotes(0);

    try {
      const { data, error: queryError } = await supabase
        .from('ratings')
        .select('*')
        .eq('user_id', user.id)
        .eq('media_type', 'movie');

      if (queryError) {
        throw new Error(`Failed to load ratings: ${queryError.message}`);
      }

      const rows = ((data ?? []) as Rating[])
        .map((row) => ({
          ...row,
          score: Number(row.score),
          elo: Number(row.elo),
        }))
        .filter((row) => targetScore === null || row.score === targetScore);

      const nextRatingsMap = new Map<number, Rating>();
      for (const row of rows) {
        nextRatingsMap.set(row.media_id, row);
      }
      setRatingsById(nextRatingsMap);

      const roundCap = targetScore !== null ? MAX_TIER_ROUNDS : MAX_ROUNDS;
      const pairs = buildMatchups(rows, roundCap);
      setMatchups(pairs);

      if (pairs.length > 0) {
        const neededIds = Array.from(
          new Set(pairs.flatMap((pair) => [pair.aId, pair.bId])),
        );
        const hydrated = await fetchMoviesByIds(neededIds);
        setMoviesById(hydrated);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start Face-off.',
      );
    } finally {
      setLoading(false);
    }
  }, [user, targetScore]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const currentPair = matchups[roundIndex] ?? null;
  const ratingA = currentPair ? ratingsById.get(currentPair.aId) ?? null : null;
  const ratingB = currentPair ? ratingsById.get(currentPair.bId) ?? null : null;
  const movieA = currentPair ? moviesById.get(currentPair.aId) ?? null : null;
  const movieB = currentPair ? moviesById.get(currentPair.bId) ?? null : null;

  const isDone = !loading && !error && matchups.length > 0 && !currentPair;
  const needsMoreRatings =
    !loading && !error && ratingsById.size < 2;

  const handleVote = async (outcome: MatchOutcome, winnerMediaId: number | null) => {
    if (saving || !ratingA || !ratingB) return;

    setSaving(true);
    setPickedId(winnerMediaId);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      const { nextA, nextB } = updateElo(ratingA.elo, ratingB.elo, outcome);
      const updatedA: Rating = { ...ratingA, elo: nextA };
      const updatedB: Rating = { ...ratingB, elo: nextB };

      const { error: upsertError } = await supabase
        .from('ratings')
        .upsert([updatedA, updatedB], {
          onConflict: 'user_id,media_type,media_id',
        });

      if (upsertError) {
        throw new Error(`Could not save Elo update: ${upsertError.message}`);
      }

      setRatingsById((prev) => {
        const next = new Map(prev);
        next.set(updatedA.media_id, updatedA);
        next.set(updatedB.media_id, updatedB);
        return next;
      });
      setCompletedVotes((prev) => prev + 1);

      if (!reducedMotion && winnerMediaId !== null) {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }

      setPickedId(null);
      setRoundIndex((prev) => prev + 1);
    } catch (err) {
      setPickedId(null);
      setError(
        err instanceof Error ? err.message : 'Could not save vote.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    if (saving) return;
    void Haptics.selectionAsync();
    if (!currentPair) {
      router.back();
      return;
    }
    setPickedId(null);
    setRoundIndex((prev) => prev + 1);
  };

  const posterA = movieA ? getPosterUrl(movieA.poster_path, 'w500') : null;
  const posterB = movieB ? getPosterUrl(movieB.poster_path, 'w500') : null;
  const titleA = movieA?.title ?? (ratingA ? `Movie #${ratingA.media_id}` : '');
  const titleB = movieB?.title ?? (ratingB ? `Movie #${ratingB.media_id}` : '');

  const headerTitle =
    targetScore !== null ? `Face-off · ${formatScore(targetScore)}` : 'Face-off';

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {headerTitle}
        </Text>
        <Chip
          label={currentPair ? 'Skip' : 'Done'}
          disabled={saving}
          onPress={handleSkip}
        />
      </View>

      {loading ? (
        <View style={styles.statusCard}>
          <ActivityIndicator size="large" color={colors.cobalt} />
          <Text style={styles.statusBody}>Setting up matchups...</Text>
        </View>
      ) : error ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Couldn't load Face-off</Text>
          <Text style={styles.statusBody}>{error}</Text>
          <Chip
            label="Try again"
            variant="lime"
            onPress={() => void loadSession()}
          />
        </View>
      ) : needsMoreRatings ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>
            {targetScore !== null
              ? `Need 2 movies rated ${formatScore(targetScore)}`
              : 'Rate 2 movies first'}
          </Text>
          <Text style={styles.statusBody}>
            {targetScore !== null
              ? `Rate another movie ${formatScore(targetScore)} to face off this score tier.`
              : 'Face-off puts your rated movies head-to-head to sharpen your Elo rankings.'}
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
      ) : isDone ? (
        <View style={styles.statusCard}>
          <Text style={styles.statusTitle}>Face-off complete</Text>
          <Text style={styles.statusBody}>
            {completedVotes > 0
              ? `Updated your Elo rankings from ${completedVotes} ${completedVotes === 1 ? 'matchup' : 'matchups'}.`
              : 'All rounds skipped. Ready for another set?'}
          </Text>
          <View style={styles.doneActions}>
            <Chip
              label="Play again"
              variant="lime"
              onPress={() => void loadSession()}
              style={styles.flexChip}
            />
            <Chip
              label="See ranks"
              variant="cobalt"
              onPress={() => router.replace('/(tabs)/ranks')}
              style={styles.flexChip}
            />
          </View>
          <Chip
            label="Back home"
            onPress={() => router.back()}
            style={styles.fullWidthChip}
          />
        </View>
      ) : ratingA && ratingB ? (
        <View style={styles.arena}>
          <Text style={styles.prompt}>
            {getPromptText(ratingA.score, ratingB.score)}
          </Text>

          <Pressable
            disabled={saving}
            onPress={() => void handleVote(1, ratingA.media_id)}
            accessibilityRole="button"
            accessibilityLabel={`Pick ${titleA}`}
            style={({ pressed }) => [
              styles.movieCard,
              pickedId === ratingA.media_id && styles.movieCardSelected,
              pressed && !saving && styles.movieCardPressed,
            ]}
          >
            <View style={styles.posterFrame}>
              {posterA ? (
                <Image
                  source={{ uri: posterA }}
                  style={styles.posterImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.posterPlaceholder} />
              )}
            </View>
            <Text style={styles.movieTitle} numberOfLines={1}>
              {titleA}
            </Text>
          </Pressable>

          <Text style={styles.vsText}>VS</Text>

          <Pressable
            disabled={saving}
            onPress={() => void handleVote(0, ratingB.media_id)}
            accessibilityRole="button"
            accessibilityLabel={`Pick ${titleB}`}
            style={({ pressed }) => [
              styles.movieCard,
              pickedId === ratingB.media_id && styles.movieCardSelected,
              pressed && !saving && styles.movieCardPressed,
            ]}
          >
            <View style={styles.posterFrame}>
              {posterB ? (
                <Image
                  source={{ uri: posterB }}
                  style={styles.posterImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.posterPlaceholder} />
              )}
            </View>
            <Text style={styles.movieTitle} numberOfLines={1}>
              {titleB}
            </Text>
          </Pressable>

          <Chip
            label="Too hard, call it a tie"
            disabled={saving}
            onPress={() => void handleVote(0.5, null)}
            style={styles.fullWidthChip}
          />

          <Text style={styles.roundText}>
            Round {roundIndex + 1} of {matchups.length}
          </Text>
        </View>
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
  arena: {
    flex: 1,
    gap: space.md,
  },
  prompt: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  movieCard: {
    ...sticker,
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  movieCardSelected: {
    backgroundColor: colors.lime,
  },
  movieCardPressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  posterFrame: {
    ...outline,
    flex: 1,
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
  movieTitle: {
    fontFamily: fonts.bold,
    fontSize: type.section,
    color: colors.ink,
  },
  vsText: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.tangerine,
    textAlign: 'center',
  },
  roundText: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
    textAlign: 'center',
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
  doneActions: {
    flexDirection: 'row',
    gap: space.sm,
    width: '100%',
  },
  flexChip: {
    flex: 1,
  },
  fullWidthChip: {
    width: '100%',
  },
});
