import type { Rating } from '../types/database';

export const DEFAULT_ELO = 1500;
export const DEFAULT_K = 32;

const MIN_SCORE = 1;
const MAX_SCORE = 10;
const SCORE_MIDPOINT = 5.5;
const ELO_PER_POINT = 100;

export type MatchOutcome = 0 | 0.5 | 1;
export type RankMode = 'score-banded' | 'pure-elo';

export interface EloUpdateResult {
  nextA: number;
  nextB: number;
}

export interface PickOpponentOptions {
  excludeMediaIds?: ReadonlySet<number>;
  maxScoreGap?: number;
}

function roundElo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Seeds a movie's starting Elo linearly from its 1.0–10.0 score around 1500.
 * 1.0 -> 1050, 5.5 -> 1500, 8.5 -> 1800, 10.0 -> 1950.
 */
export function initialElo(score: number): number {
  const clamped = Math.max(MIN_SCORE, Math.min(MAX_SCORE, score));
  return roundElo(DEFAULT_ELO + (clamped - SCORE_MIDPOINT) * ELO_PER_POINT);
}

/**
 * Expected win probability (0..1) for movie A against movie B.
 */
export function expectedScore(eloA: number, eloB: number): number {
  return 1 / (1 + Math.pow(10, (eloB - eloA) / 400));
}

/**
 * Computes updated Elo ratings after a head-to-head comparison.
 * outcome: 1 if A wins, 0 if B wins, 0.5 for a tie.
 */
export function updateElo(
  eloA: number,
  eloB: number,
  outcome: MatchOutcome,
  k: number = DEFAULT_K,
): EloUpdateResult {
  const expectedA = expectedScore(eloA, eloB);
  const expectedB = 1 - expectedA;

  return {
    nextA: roundElo(eloA + k * (outcome - expectedA)),
    nextB: roundElo(eloB + k * (1 - outcome - expectedB)),
  };
}

/**
 * Picks the closest-rated opponent for `target` from `pool`.
 * Prefers opponents within `maxScoreGap` (default 0.5), falling back to the full pool.
 */
export function pickNextOpponent(
  target: Rating,
  pool: readonly Rating[],
  options: PickOpponentOptions = {},
): Rating | null {
  const { excludeMediaIds, maxScoreGap = 0.5 } = options;

  const eligible = pool.filter((item) => {
    const isSameItem =
      item.media_type === target.media_type && item.media_id === target.media_id;
    if (isSameItem) return false;
    if (excludeMediaIds?.has(item.media_id)) return false;
    return true;
  });

  if (eligible.length === 0) return null;

  const banded = eligible.filter(
    (item) => Math.abs(item.score - target.score) <= maxScoreGap,
  );
  const candidates = banded.length > 0 ? banded : eligible;

  let best = candidates[0];
  let bestEloGap = Math.abs(best.elo - target.elo);
  let bestScoreGap = Math.abs(best.score - target.score);

  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const eloGap = Math.abs(candidate.elo - target.elo);
    const scoreGap = Math.abs(candidate.score - target.score);

    if (
      eloGap < bestEloGap ||
      (eloGap === bestEloGap && scoreGap < bestScoreGap)
    ) {
      best = candidate;
      bestEloGap = eloGap;
      bestScoreGap = scoreGap;
    }
  }

  return best;
}

/**
 * Returns a new array of ratings sorted for the Ranks screen.
 */
export function sortByRank(
  ratings: readonly Rating[],
  mode: RankMode = 'score-banded',
): Rating[] {
  return [...ratings].sort((a, b) => {
    if (mode === 'score-banded') {
      if (b.score !== a.score) return b.score - a.score;
      return b.elo - a.elo;
    }
    if (b.elo !== a.elo) return b.elo - a.elo;
    return b.score - a.score;
  });
}
