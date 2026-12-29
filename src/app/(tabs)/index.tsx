import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Chip } from '../../components/Chip';
import { DeckCard } from '../../components/DeckCard';
import {
  DeckFinderModal,
  type DeckFinderMode,
} from '../../components/DeckFinderModal';
import { useAuth } from '../../hooks/useAuth';
import {
  clearDeckPreviewCache,
  fetchAllDecks,
  fetchDeckPreview,
  fetchExcludedMovieIds,
  type DeckPreview,
} from '../../lib/decks';
import { handleSwipeAction } from '../../lib/swipeActions';
import {
  formatMovieSubtitle,
  getPosterUrl,
  searchMovies,
} from '../../lib/tmdb';
import type { Deck, DeckCategory } from '../../types/database';
import type { Movie } from '../../types/media';
import {
  colors,
  fonts,
  outline,
  radius,
  space,
  sticker,
  type,
} from '../../theme';

type CategoryFilter = 'all' | Exclude<DeckCategory, 'mix'>;

const PREVIEW_BATCH_SIZE = 4;
const MIN_PICKER_YEAR = 1970;
const CURRENT_YEAR = new Date().getFullYear();
const PICKER_YEARS: readonly number[] = Array.from(
  { length: CURRENT_YEAR - MIN_PICKER_YEAR + 1 },
  (_, index) => CURRENT_YEAR - index,
);

const CATEGORY_OPTIONS: readonly { key: CategoryFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'franchise', label: 'Worlds' },
  { key: 'era', label: 'Years & Eras' },
  { key: 'genre', label: 'Genres' },
  { key: 'studio', label: 'Studios' },
  { key: 'director', label: 'Directors' },
  { key: 'actor', label: 'Actors' },
];

interface MiniGameItem {
  id: string;
  label: string;
  badge: string;
  bg: string;
  textColor: string;
  available: boolean;
}

const MINI_GAMES: readonly MiniGameItem[] = [
  {
    id: 'face-off',
    label: 'Face-off',
    badge: 'VS',
    bg: colors.tangerine,
    textColor: colors.ink,
    available: true,
  },
  {
    id: 'blind-rank',
    label: 'Blind rank',
    badge: '#1',
    bg: colors.cobalt,
    textColor: colors.surface,
    available: true,
  },
  {
    id: 'hot-take',
    label: 'Hot take',
    badge: '?!',
    bg: colors.lime,
    textColor: colors.ink,
    available: true,
  },
  {
    id: 'daily',
    label: 'Daily',
    badge: '★',
    bg: colors.surface,
    textColor: colors.ink,
    available: false,
  },
];

export default function HomeScreen() {
  const { user } = useAuth();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [excludedIds, setExcludedIds] = useState<Set<number>>(new Set());
  const [previews, setPreviews] = useState<Record<string, DeckPreview>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] =
    useState<CategoryFilter>('all');

  // Direct movie + deck search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [movieResults, setMovieResults] = useState<Movie[]>([]);
  const [searchingMovies, setSearchingMovies] = useState(false);
  const [movieSearchError, setMovieSearchError] = useState<string | null>(null);
  const [savingLaterId, setSavingLaterId] = useState<number | null>(null);
  const [savedLaterIds, setSavedLaterIds] = useState<Set<number>>(new Set());
  const [yearModalOpen, setYearModalOpen] = useState(false);
  const [finderMode, setFinderMode] = useState<DeckFinderMode | null>(null);

  const inFlightSlugsRef = useRef<Set<string>>(new Set());
  const previewsRef = useRef<Record<string, DeckPreview>>({});

  useEffect(() => {
    previewsRef.current = previews;
  }, [previews]);

  const loadHomeData = useCallback(
    async (isRefresh = false) => {
      if (!user) return;

      if (isRefresh) {
        setRefreshing(true);
        clearDeckPreviewCache();
        inFlightSlugsRef.current.clear();
        setPreviews({});
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const [loadedDecks, nextExcluded] = await Promise.all([
          fetchAllDecks(),
          fetchExcludedMovieIds(user.id),
        ]);

        setDecks(loadedDecks);
        setExcludedIds(nextExcluded);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Could not load decks.';
        setError(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user],
  );

  useEffect(() => {
    void loadHomeData(false);
  }, [loadHomeData]);

  // Refresh progress counts when returning from a swipe or rating session.
  useFocusEffect(
    useCallback(() => {
      if (!user || decks.length === 0) return;

      let active = true;
      const syncProgress = async () => {
        try {
          const nextExcluded = await fetchExcludedMovieIds(user.id);
          if (!active) return;
          setExcludedIds(nextExcluded);

          const loadedSlugs = Object.keys(previewsRef.current);
          await Promise.all(
            loadedSlugs.map(async (slug) => {
              try {
                const updated = await fetchDeckPreview(slug, nextExcluded);
                if (active) {
                  setPreviews((prev) => ({ ...prev, [slug]: updated }));
                }
              } catch {
                // Keep previous preview on transient error.
              }
            }),
          );
        } catch {
          // Non-blocking progress refresh.
        }
      };

      void syncProgress();
      return () => {
        active = false;
      };
    }, [user, decks.length]),
  );

  // Debounced live TMDB movie search when Search is open.
  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setMovieResults([]);
      setMovieSearchError(null);
      setSearchingMovies(false);
      return;
    }

    let cancelled = false;
    setSearchingMovies(true);
    setMovieSearchError(null);

    const timer = setTimeout(() => {
      void searchMovies(trimmed)
        .then((res) => {
          if (!cancelled) {
            setMovieResults(res.results.slice(0, 10));
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setMovieSearchError(
              err instanceof Error ? err.message : 'Movie search failed.',
            );
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearchingMovies(false);
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchOpen, searchQuery]);

  const openDeck = (deck: { slug: string; title: string }) => {
    router.push({
      pathname: '/swipe/[deck]',
      params: { deck: deck.slug, title: deck.title },
    });
  };

  const openYearDeck = (year: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setYearModalOpen(false);
    openDeck({ slug: `year-${year}`, title: String(year) });
  };

  const openRateMovie = (movie: Movie) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const posterUrl = getPosterUrl(movie.poster_path, 'w500');
    router.push({
      pathname: '/rate/[id]',
      params: {
        id: String(movie.id),
        title: movie.title,
        ...(posterUrl ? { posterUrl } : {}),
      },
    });
  };

  const handleSaveMovieLater = async (movie: Movie) => {
    if (!user || savingLaterId === movie.id || savedLaterIds.has(movie.id)) {
      return;
    }
    setSavingLaterId(movie.id);
    try {
      await handleSwipeAction({
        action: 'later',
        userId: user.id,
        mediaType: 'movie',
        movieId: movie.id,
        title: movie.title,
      });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSavedLaterIds((prev) => new Set(prev).add(movie.id));
      setExcludedIds((prev) => new Set(prev).add(movie.id));
    } catch (err) {
      Alert.alert(
        'Could not save movie',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setSavingLaterId(null);
    }
  };

  const mixDeck = useMemo(
    () => decks.find((deck) => deck.slug === 'mix'),
    [decks],
  );

  const nonMixDecks = useMemo(
    () => decks.filter((deck) => deck.slug !== 'mix'),
    [decks],
  );

  const keepGoingDeck = useMemo(() => {
    if (nonMixDecks.length === 0) return null;
    const inProgress = nonMixDecks.find(
      (deck) => (previews[deck.slug]?.swipedCards ?? 0) > 0,
    );
    return inProgress ?? nonMixDecks[0];
  }, [nonMixDecks, previews]);

  const trimmedQuery = searchQuery.trim();
  const searchedYear = /^\d{4}$/.test(trimmedQuery)
    ? Number(trimmedQuery)
    : null;
  const validSearchedYear =
    searchedYear !== null &&
    searchedYear >= 1950 &&
    searchedYear <= CURRENT_YEAR
      ? searchedYear
      : null;

  const filteredGridDecks = useMemo(() => {
    const query = trimmedQuery.toLowerCase();
    return nonMixDecks.filter((deck) => {
      if (
        !query &&
        selectedCategory === 'all' &&
        keepGoingDeck &&
        deck.slug === keepGoingDeck.slug
      ) {
        return false;
      }
      if (selectedCategory !== 'all' && deck.category !== selectedCategory) {
        return false;
      }
      if (query) {
        const titleMatch = deck.title.toLowerCase().includes(query);
        const subtitleMatch =
          deck.subtitle?.toLowerCase().includes(query) ?? false;
        return titleMatch || subtitleMatch;
      }
      return true;
    });
  }, [nonMixDecks, selectedCategory, trimmedQuery, keepGoingDeck]);

  const showKeepGoing =
    !trimmedQuery && selectedCategory === 'all' && keepGoingDeck !== null;

  // Stream real TMDB poster previews in small batches for visible decks (avoids rate-limit bursts).
  const visibleSlugs = useMemo(() => {
    const slugs: string[] = [];
    if (showKeepGoing && keepGoingDeck) {
      slugs.push(keepGoingDeck.slug);
    }
    for (const deck of filteredGridDecks) {
      slugs.push(deck.slug);
    }
    return slugs;
  }, [showKeepGoing, keepGoingDeck, filteredGridDecks]);

  useEffect(() => {
    if (visibleSlugs.length === 0) return;
    let cancelled = false;

    const missing = visibleSlugs.filter(
      (slug) => !previews[slug] && !inFlightSlugsRef.current.has(slug),
    );
    if (missing.length === 0) return;

    const loadBatches = async () => {
      for (let i = 0; i < missing.length; i += PREVIEW_BATCH_SIZE) {
        if (cancelled) return;
        const batch = missing.slice(i, i + PREVIEW_BATCH_SIZE);
        for (const slug of batch) {
          inFlightSlugsRef.current.add(slug);
        }

        await Promise.all(
          batch.map(async (slug) => {
            try {
              const preview = await fetchDeckPreview(slug, excludedIds);
              if (!cancelled) {
                setPreviews((prev) => ({ ...prev, [slug]: preview }));
              }
            } catch {
              // Individual deck preview errors leave the card clickable.
            } finally {
              inFlightSlugsRef.current.delete(slug);
            }
          }),
        );
      }
    };

    void loadBatches();
    return () => {
      cancelled = true;
    };
  }, [visibleSlugs, excludedIds]);

  const toggleSearch = () => {
    void Haptics.selectionAsync();
    setSearchOpen((prev) => {
      if (prev) {
        setSearchQuery('');
        setMovieResults([]);
        setMovieSearchError(null);
      }
      return !prev;
    });
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadHomeData(true)}
            tintColor={colors.cobalt}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.brand} numberOfLines={1}>
            Peanut Gallery
          </Text>
          <Chip
            label={searchOpen ? 'Close' : 'Search'}
            selected={searchOpen}
            onPress={toggleSearch}
          />
        </View>

        {searchOpen ? (
          <View style={styles.searchSection}>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search any movie to rate, or find a deck..."
              placeholderTextColor={`${colors.ink}66`}
              autoFocus
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              style={styles.searchInput}
            />

            {validSearchedYear !== null ? (
              <Pressable
                onPress={() => openYearDeck(validSearchedYear)}
                style={({ pressed }) => [
                  styles.yearSearchCard,
                  pressed && styles.heroPressed,
                ]}
              >
                <View style={styles.yearCardText}>
                  <Text style={styles.yearCardTitle}>
                    Movies from {validSearchedYear}
                  </Text>
                  <Text style={styles.yearCardSubtitle}>
                    Swipe the top releases of {validSearchedYear}
                  </Text>
                </View>
                <View style={styles.mixPill}>
                  <Text style={styles.mixPillText}>Open →</Text>
                </View>
              </Pressable>
            ) : null}

            {trimmedQuery.length >= 2 ? (
              <View style={styles.movieResultsSection}>
                <Text style={styles.sectionTitle}>Movies</Text>
                {searchingMovies ? (
                  <View style={styles.compactStatusCard}>
                    <ActivityIndicator size="small" color={colors.cobalt} />
                    <Text style={styles.statusBody}>Searching movies...</Text>
                  </View>
                ) : movieSearchError ? (
                  <View style={styles.compactStatusCard}>
                    <Text style={styles.statusBody}>{movieSearchError}</Text>
                  </View>
                ) : movieResults.length === 0 ? (
                  <View style={styles.compactStatusCard}>
                    <Text style={styles.statusBody}>
                      No movies found for "{trimmedQuery}".
                    </Text>
                  </View>
                ) : (
                  <View style={styles.movieResultsList}>
                    {movieResults.map((movie) => {
                      const posterUrl = getPosterUrl(movie.poster_path, 'w342');
                      const subtitle = formatMovieSubtitle(movie) || 'Movie';
                      const isSavedLater = savedLaterIds.has(movie.id);
                      const isSaving = savingLaterId === movie.id;

                      return (
                        <View key={movie.id} style={styles.movieRow}>
                          <View style={styles.moviePosterFrame}>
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

                          <View style={styles.movieMeta}>
                            <Text style={styles.movieTitle} numberOfLines={1}>
                              {movie.title}
                            </Text>
                            <Text
                              style={styles.movieSubtitle}
                              numberOfLines={1}
                            >
                              {subtitle}
                            </Text>
                          </View>

                          <View style={styles.movieActions}>
                            <Chip
                              label={
                                isSavedLater ? 'Saved' : isSaving ? '...' : 'Later'
                              }
                              variant={isSavedLater ? 'lime' : 'default'}
                              disabled={isSavedLater || isSaving}
                              onPress={() => void handleSaveMovieLater(movie)}
                            />
                            <Chip
                              label="Rate"
                              variant="tangerine"
                              onPress={() => openRateMovie(movie)}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            ) : null}
          </View>
        ) : null}

        {!trimmedQuery ? (
          <>
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                openDeck({
                  slug: mixDeck?.slug ?? 'mix',
                  title: mixDeck?.title ?? 'Mix',
                });
              }}
              style={({ pressed }) => [
                styles.heroCard,
                pressed && styles.heroPressed,
              ]}
            >
              <Text style={styles.heroTitle}>Just watched something?</Text>
              <Text style={styles.heroBody}>
                Jump into Mix, search a movie above, or pick a deck below.
              </Text>
              <View style={styles.heroButtonRow}>
                <View style={styles.mixPill}>
                  <Text style={styles.mixPillText}>Start Mix →</Text>
                </View>
              </View>
            </Pressable>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Mini games</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.miniGamesRow}
              >
                {MINI_GAMES.map((game) => (
                  <Pressable
                    key={game.id}
                    disabled={!game.available}
                    onPress={() => {
                      if (!game.available) return;
                      void Haptics.impactAsync(
                        Haptics.ImpactFeedbackStyle.Light,
                      );
                      if (game.id === 'face-off') {
                        router.push('/face-off');
                      } else if (game.id === 'blind-rank') {
                        router.push('/blind-rank');
                      } else if (game.id === 'hot-take') {
                        router.push('/hot-take');
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      game.available
                        ? `Play ${game.label}`
                        : `${game.label}, coming soon`
                    }
                    style={styles.miniGameItem}
                  >
                    {({ pressed }) => (
                      <>
                        <View
                          style={[
                            styles.miniGameCircle,
                            { backgroundColor: game.bg },
                            !game.available && styles.miniGameDisabled,
                            pressed &&
                              game.available &&
                              styles.miniGameCirclePressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniGameBadge,
                              { color: game.textColor },
                            ]}
                          >
                            {game.badge}
                          </Text>
                        </View>
                        <Text style={styles.miniGameLabel} numberOfLines={1}>
                          {game.label}
                        </Text>
                        {!game.available ? (
                          <Text style={styles.miniGameSoon}>Soon</Text>
                        ) : null}
                      </>
                    )}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </>
        ) : null}

        {loading ? (
          <View style={styles.statusCard}>
            <ActivityIndicator size="large" color={colors.cobalt} />
            <Text style={styles.statusBody}>Loading decks...</Text>
          </View>
        ) : error ? (
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>Couldn't load decks</Text>
            <Text style={styles.statusBody}>{error}</Text>
            <Chip
              label="Try again"
              variant="lime"
              onPress={() => void loadHomeData(false)}
            />
          </View>
        ) : (
          <>
            {showKeepGoing && keepGoingDeck ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Keep going</Text>
                <DeckCard
                  layout="wide"
                  title={keepGoingDeck.title}
                  subtitle={keepGoingDeck.subtitle}
                  accent={keepGoingDeck.accent}
                  posterUrls={previews[keepGoingDeck.slug]?.posterUrls ?? []}
                  totalCards={previews[keepGoingDeck.slug]?.totalCards}
                  swipedCards={previews[keepGoingDeck.slug]?.swipedCards ?? 0}
                  onPress={() => openDeck(keepGoingDeck)}
                />
              </View>
            ) : null}

            {!trimmedQuery ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
              >
                {CATEGORY_OPTIONS.map((option) => (
                  <Chip
                    key={option.key}
                    label={option.label}
                    selected={selectedCategory === option.key}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setSelectedCategory(option.key);
                    }}
                  />
                ))}
              </ScrollView>
            ) : filteredGridDecks.length > 0 ? (
              <Text style={styles.sectionTitle}>Decks</Text>
            ) : null}

            {!trimmedQuery && selectedCategory === 'era' ? (
              <View style={styles.yearPickerCard}>
                <View style={styles.yearCardText}>
                  <Text style={styles.yearCardTitle}>Pick any year</Text>
                  <Text style={styles.yearCardSubtitle}>
                    Swipe movies from {MIN_PICKER_YEAR} to {CURRENT_YEAR} straight from TMDB.
                  </Text>
                </View>
                <View style={styles.yearQuickRow}>
                  {[CURRENT_YEAR - 1, 2019, 2016, 2007].map((year) => (
                    <Chip
                      key={year}
                      label={String(year)}
                      onPress={() => openYearDeck(year)}
                    />
                  ))}
                  <Chip
                    label="All years →"
                    variant="cobalt"
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setYearModalOpen(true);
                    }}
                  />
                </View>
              </View>
            ) : null}

            {!trimmedQuery &&
            (selectedCategory === 'studio' ||
              selectedCategory === 'director' ||
              selectedCategory === 'actor') ? (
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setFinderMode(selectedCategory);
                }}
                style={({ pressed }) => [
                  styles.yearSearchCard,
                  pressed && styles.heroPressed,
                ]}
              >
                <View style={styles.yearCardText}>
                  <Text style={styles.yearCardTitle}>
                    {selectedCategory === 'studio'
                      ? 'Find any studio'
                      : selectedCategory === 'director'
                        ? 'Find any director'
                        : 'Find any actor'}
                  </Text>
                  <Text style={styles.yearCardSubtitle}>
                    {selectedCategory === 'studio'
                      ? 'Search any studio on TMDB to build a deck on the fly.'
                      : selectedCategory === 'director'
                        ? 'Search any director on TMDB — movies they directed only.'
                        : 'Search any actor on TMDB to swipe their filmography.'}
                  </Text>
                </View>
                <View style={styles.mixPill}>
                  <Text style={styles.mixPillText}>Search →</Text>
                </View>
              </Pressable>
            ) : null}

            {filteredGridDecks.length > 0 ? (
              <View style={styles.grid}>
                {filteredGridDecks.map((deck) => {
                  const preview = previews[deck.slug];
                  return (
                    <DeckCard
                      key={deck.slug}
                      layout="grid"
                      title={deck.title}
                      subtitle={deck.subtitle}
                      accent={deck.accent}
                      posterUrls={preview?.posterUrls ?? []}
                      totalCards={preview?.totalCards}
                      swipedCards={preview?.swipedCards ?? 0}
                      onPress={() => openDeck(deck)}
                      style={styles.gridCard}
                    />
                  );
                })}
              </View>
            ) : !trimmedQuery ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusBody}>
                  No decks match your filter.
                </Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Pick any year modal */}
      <Modal
        visible={yearModalOpen}
        animationType="slide"
        onRequestClose={() => setYearModalOpen(false)}
      >
        <SafeAreaView style={styles.screen}>
          <View style={styles.yearModalHeader}>
            <Text style={styles.brand}>Pick a year</Text>
            <Chip label="Done" onPress={() => setYearModalOpen(false)} />
          </View>
          <ScrollView
            contentContainerStyle={styles.yearGrid}
            showsVerticalScrollIndicator={false}
          >
            {PICKER_YEARS.map((year) => (
              <Chip
                key={year}
                label={String(year)}
                onPress={() => openYearDeck(year)}
                style={styles.yearGridChip}
              />
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Dynamic Director / Actor / Studio finder modal */}
      <DeckFinderModal
        mode={finderMode}
        onClose={() => setFinderMode(null)}
        onSelectDeck={(slug, title) => openDeck({ slug, title })}
      />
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
  brand: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  searchSection: {
    gap: space.md,
  },
  searchInput: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 44,
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  movieResultsSection: {
    gap: space.sm,
  },
  movieResultsList: {
    gap: space.sm,
  },
  movieRow: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.sm,
    gap: space.sm,
  },
  moviePosterFrame: {
    ...outline,
    width: 40,
    height: 52,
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
  movieMeta: {
    flex: 1,
    gap: space.xs,
  },
  movieTitle: {
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.ink,
  },
  movieSubtitle: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  movieActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  compactStatusCard: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  heroCard: {
    ...sticker,
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
  },
  heroPressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  heroTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  heroBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  heroButtonRow: {
    flexDirection: 'row',
    marginTop: space.xs,
  },
  mixPill: {
    ...outline,
    backgroundColor: colors.cobalt,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  mixPillText: {
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.surface,
  },
  section: {
    gap: space.sm,
  },
  sectionTitle: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  miniGamesRow: {
    gap: space.md,
    paddingVertical: space.xs,
    paddingRight: space.md,
  },
  miniGameItem: {
    alignItems: 'center',
    width: 76,
    gap: space.xs,
  },
  miniGameCircle: {
    ...sticker,
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniGameCirclePressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  miniGameDisabled: {
    opacity: 0.5,
  },
  miniGameBadge: {
    fontFamily: fonts.display,
    fontSize: type.section,
  },
  miniGameLabel: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
    textAlign: 'center',
  },
  miniGameSoon: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
    opacity: 0.6,
  },
  filterRow: {
    gap: space.sm,
    paddingVertical: space.xs,
    paddingRight: space.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: space.md,
  },
  gridCard: {
    width: '48%',
  },
  yearPickerCard: {
    ...sticker,
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  yearSearchCard: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
  },
  yearCardText: {
    flex: 1,
    gap: space.xs,
  },
  yearCardTitle: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  yearCardSubtitle: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  yearQuickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  yearModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.md,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    rowGap: space.sm,
  },
  yearGridChip: {
    width: '31%',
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
