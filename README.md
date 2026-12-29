# Peanut Gallery

A playful mobile app for swiping, rating, and ranking movies and shows with friends.

## Stack
- **App:** Expo (React Native) with strict TypeScript
- **Backend:** Supabase (Auth, Postgres with Row-Level Security, Edge Functions)
- **Catalog:** TMDB API (proxied through a Supabase Edge Function)

## Docs
- [Architecture](docs/ARCHITECTURE.md)
- [Design system](docs/DESIGN.md)
- [Agent rules](AGENTS.md)

## Elo ranking (`src/lib/elo.ts`)

Movies get both a `1.0`–`10.0` score (in `0.5` steps) and an `elo` rating stored in `public.ratings`. The score captures your overall tier, while Elo breaks ties and orders your list through head-to-head comparisons.

### 1. Starting Elo from score (`initialElo`)
Seed a movie's initial Elo linearly around `1500` based on its score:

```text
initialElo(score) = 1500 + (score - 5.5) * 100
```

- `1.0` → `1050`, `5.5` → `1500`, `8.5` → `1800`, `10.0` → `1950` (`0.5` step = `50` Elo).
- Keeps **Ranks** roughly ordered right away before any comparisons happen.

### 2. Head-to-head update (`expectedScore`, `updateElo`)
For movie A (`R_A`) vs movie B (`R_B`), expected win probability is:

```text
E_A = 1 / (1 + 10 ^ ((R_B - R_A) / 400))
E_B = 1 - E_A
```

After a comparison (`outcome`: `1` = A wins, `0` = B wins, `0.5` = tie) with default `K = 32`:

```text
nextA = R_A + K * (outcome - E_A)
nextB = R_B + K * ((1 - outcome) - E_B)
```

- Equal matchups shift by `±16`; upsets swing up to `±32`; expected wins barely move.
- Zero-sum updates keep average Elo stable over time.

### 3. Picking matchups (`pickNextOpponent`)
- **Post-rating placement:** Binary-search against existing movies near the same score/Elo band (2–3 quick comparisons right after rating).
- **Ranks tie-breaker mode:** Pair movies with the smallest Elo gap (especially tied on the same `score`).

### 4. Score vs Elo ordering options
- **Score-banded (recommended):** Sort by `score DESC, elo DESC` and compare movies within the same (or ±0.5) score tier so an `8.5` never passes a `9.5`.
- **Pure Elo:** Sort by `elo DESC` and treat `score` as your initial impression snapshot.

### Planned pure exports
- `initialElo(score: number): number`
- `expectedScore(eloA: number, eloB: number): number`
- `updateElo(eloA: number, eloB: number, outcome: 0 | 0.5 | 1, k?: number): { nextA: number; nextB: number }`
- `pickNextOpponent(target: Rating, pool: readonly Rating[]): Rating | null`

