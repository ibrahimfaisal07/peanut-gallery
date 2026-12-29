import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Chip } from '../../components/Chip';
import { useWatchLater, type WatchLaterItem } from '../../hooks/useWatchLater';
import {
  formatMovieSubtitle,
  getPosterUrl,
  searchMovies,
} from '../../lib/tmdb';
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

function getRowSubtitle(item: WatchLaterItem): string {
  if (item.friendUsernames.length === 1) {
    return `@${item.friendUsernames[0]} wants this too`;
  }
  if (item.friendUsernames.length > 1) {
    return `${item.friendUsernames.length} friends want this too`;
  }
  if (item.movie) {
    return formatMovieSubtitle(item.movie) || 'Saved for later';
  }
  return 'Saved for later';
}

export default function LaterScreen() {
  const reducedMotion = useReducedMotion();
  const {
    items,
    loading,
    refreshing,
    error,
    refresh,
    reload,
    sync,
    addMovie,
    removeMovie,
  } = useWatchLater();

  // Spin-it picker state
  const [spinModalOpen, setSpinModalOpen] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [spinCandidate, setSpinCandidate] = useState<WatchLaterItem | null>(
    null,
  );
  const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Add movie search modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Movie[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);

  const savedIds = useMemo(
    () => new Set(items.map((item) => item.mediaId)),
    [items],
  );

  // Silently sync when returning from Rate modal or Swipe decks.
  useFocusEffect(
    useCallback(() => {
      void sync();
    }, [sync]),
  );

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) {
        clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  // Debounced TMDB search inside the Add modal.
  useEffect(() => {
    if (!addModalOpen) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchError(null);

    const timer = setTimeout(() => {
      void searchMovies(trimmed)
        .then((res) => {
          if (!cancelled) {
            setSearchResults(res.results);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setSearchError(
              err instanceof Error ? err.message : 'Search failed.',
            );
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearching(false);
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [addModalOpen, searchQuery]);

  const openRateForItem = (item: WatchLaterItem) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const title = item.movie?.title ?? `Movie #${item.mediaId}`;
    const posterUrl = item.movie
      ? getPosterUrl(item.movie.poster_path, 'w500')
      : null;

    setSpinModalOpen(false);
    router.push({
      pathname: '/rate/[id]',
      params: {
        id: String(item.mediaId),
        title,
        ...(posterUrl ? { posterUrl } : {}),
      },
    });
  };

  const confirmRemoveItem = (item: WatchLaterItem) => {
    const title = item.movie?.title ?? `Movie #${item.mediaId}`;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert('Remove from Watch later?', title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void removeMovie(item.mediaId).catch((err) => {
            Alert.alert(
              'Error',
              err instanceof Error ? err.message : 'Could not remove movie.',
            );
          });
        },
      },
    ]);
  };

  const runSpin = () => {
    if (items.length === 0) return;
    if (spinTimerRef.current) {
      clearTimeout(spinTimerRef.current);
      spinTimerRef.current = null;
    }

    setSpinModalOpen(true);

    if (items.length === 1 || reducedMotion) {
      const winner = items[Math.floor(Math.random() * items.length)];
      setSpinCandidate(winner);
      setSpinning(false);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return;
    }

    setSpinning(true);
    const totalTicks = 12;
    let tick = 0;
    let lastIndex = -1;

    const step = () => {
      let nextIndex = Math.floor(Math.random() * items.length);
      if (nextIndex === lastIndex && items.length > 1) {
        nextIndex = (nextIndex + 1) % items.length;
      }
      lastIndex = nextIndex;
      setSpinCandidate(items[nextIndex]);

      tick += 1;
      if (tick >= totalTicks) {
        setSpinning(false);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        spinTimerRef.current = null;
        return;
      }

      void Haptics.selectionAsync();
      const delay = 55 + tick * 18;
      spinTimerRef.current = setTimeout(step, delay);
    };

    step();
  };

  const handleAddSearchResult = async (movie: Movie) => {
    if (savedIds.has(movie.id) || savingId === movie.id) return;
    setSavingId(movie.id);
    try {
      await addMovie(movie);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (err) {
      Alert.alert(
        'Could not add movie',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setSavingId(null);
    }
  };

  const closeAddModal = () => {
    setAddModalOpen(false);
    setSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
  };

  const spinPosterUrl = spinCandidate?.movie
    ? getPosterUrl(spinCandidate.movie.poster_path, 'w500')
    : null;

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
          <Text style={styles.headerTitle}>Watch later</Text>
          <Chip
            label="Add"
            onPress={() => {
              void Haptics.selectionAsync();
              setAddModalOpen(true);
            }}
          />
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Can't decide?</Text>
          <Text style={styles.heroBody}>Let fate pick tonight.</Text>
          <View style={styles.heroButtonRow}>
            <Chip
              label="Spin it"
              variant="tangerine"
              disabled={items.length === 0}
              onPress={runSpin}
            />
          </View>
        </View>

        {loading ? (
          <View style={styles.statusCard}>
            <ActivityIndicator size="large" color={colors.cobalt} />
            <Text style={styles.statusBody}>Loading your list...</Text>
          </View>
        ) : error ? (
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>Couldn't load list</Text>
            <Text style={styles.statusBody}>{error}</Text>
            <Chip
              label="Try again"
              variant="lime"
              onPress={() => void reload()}
            />
          </View>
        ) : items.length === 0 ? (
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>Nothing saved yet</Text>
            <Text style={styles.statusBody}>
              Swipe up on movies you want to watch, or tap Add to search for one.
            </Text>
            <Chip
              label="Add a movie"
              variant="lime"
              onPress={() => setAddModalOpen(true)}
            />
          </View>
        ) : (
          <>
            <View style={styles.list}>
              {items.map((item) => {
                const title = item.movie?.title ?? `Movie #${item.mediaId}`;
                const subtitle = getRowSubtitle(item);
                const posterUrl = item.movie
                  ? getPosterUrl(item.movie.poster_path, 'w342')
                  : null;

                return (
                  <Pressable
                    key={item.mediaId}
                    onLongPress={() => confirmRemoveItem(item)}
                    style={styles.row}
                  >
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
                    </View>

                    <View style={styles.rowMeta}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {title}
                      </Text>
                      <Text style={styles.rowSubtitle} numberOfLines={1}>
                        {subtitle}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => openRateForItem(item)}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${title} as seen and rate it`}
                      hitSlop={8}
                      style={({ pressed }) => [
                        styles.checkButton,
                        pressed && styles.checkButtonPressed,
                      ]}
                    >
                      <Text style={styles.checkIcon}>✓</Text>
                    </Pressable>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.hint}>
              Tap ✓ once you've seen it, then rate it. Long-press to remove.
            </Text>
          </>
        )}
      </ScrollView>

      {/* Spin-it picker modal */}
      <Modal
        visible={spinModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!spinning) setSpinModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.spinModalCard}>
            <Text style={styles.modalTitle}>
              {spinning ? 'Picking tonight...' : 'Tonight you watch'}
            </Text>

            <View style={styles.spinPosterFrame}>
              {spinPosterUrl ? (
                <Image
                  source={{ uri: spinPosterUrl }}
                  style={styles.posterImage}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.posterPlaceholder} />
              )}
            </View>

            <View style={styles.spinInfo}>
              <Text style={styles.spinMovieTitle} numberOfLines={2}>
                {spinCandidate?.movie?.title ??
                  (spinCandidate ? `Movie #${spinCandidate.mediaId}` : '')}
              </Text>
              {spinCandidate ? (
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {getRowSubtitle(spinCandidate)}
                </Text>
              ) : null}
            </View>

            <View style={styles.spinActions}>
              <Chip
                label="Spin again"
                variant="tangerine"
                disabled={spinning || items.length < 2}
                onPress={runSpin}
                style={styles.flexChip}
              />
              <Chip
                label="Seen ✓"
                variant="lime"
                disabled={spinning || !spinCandidate}
                onPress={() => {
                  if (spinCandidate) openRateForItem(spinCandidate);
                }}
                style={styles.flexChip}
              />
            </View>

            <Chip
              label="Close"
              disabled={spinning}
              onPress={() => setSpinModalOpen(false)}
              style={styles.fullWidthChip}
            />
          </View>
        </View>
      </Modal>

      {/* Add movie via TMDB search modal */}
      <Modal
        visible={addModalOpen}
        animationType="slide"
        onRequestClose={closeAddModal}
      >
        <SafeAreaView style={styles.screen}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.addModalHeader}>
              <Text style={styles.headerTitle}>Add to later</Text>
              <Chip label="Done" onPress={closeAddModal} />
            </View>

            <View style={styles.searchBarWrap}>
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search any movie..."
                placeholderTextColor={`${colors.ink}66`}
                autoFocus
                autoCorrect={false}
                clearButtonMode="while-editing"
                returnKeyType="search"
                style={styles.searchInput}
              />
            </View>

            <ScrollView
              contentContainerStyle={styles.searchList}
              keyboardShouldPersistTaps="handled"
            >
              {searching ? (
                <View style={styles.statusCard}>
                  <ActivityIndicator size="large" color={colors.cobalt} />
                  <Text style={styles.statusBody}>Searching TMDB...</Text>
                </View>
              ) : searchError ? (
                <View style={styles.statusCard}>
                  <Text style={styles.statusBody}>{searchError}</Text>
                </View>
              ) : searchQuery.trim().length < 2 ? (
                <View style={styles.statusCard}>
                  <Text style={styles.statusBody}>
                    Type a movie title to add it straight to Watch later.
                  </Text>
                </View>
              ) : searchResults.length === 0 ? (
                <View style={styles.statusCard}>
                  <Text style={styles.statusBody}>No movies found.</Text>
                </View>
              ) : (
                searchResults.map((movie) => {
                  const isSaved = savedIds.has(movie.id);
                  const isSaving = savingId === movie.id;
                  const posterUrl = getPosterUrl(movie.poster_path, 'w342');
                  const subtitle = formatMovieSubtitle(movie) || 'Movie';

                  return (
                    <View key={movie.id} style={styles.row}>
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
                      </View>

                      <View style={styles.rowMeta}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {movie.title}
                        </Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          {subtitle}
                        </Text>
                      </View>

                      <Chip
                        label={isSaved ? 'Saved' : isSaving ? '...' : '+ Add'}
                        variant={isSaved ? 'lime' : 'default'}
                        disabled={isSaved || isSaving}
                        onPress={() => void handleAddSearchResult(movie)}
                      />
                    </View>
                  );
                })
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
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
  heroCard: {
    ...sticker,
    backgroundColor: colors.lime,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.xs,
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
    marginTop: space.sm,
  },
  list: {
    gap: space.md,
  },
  row: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
  },
  posterFrame: {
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
  rowMeta: {
    flex: 1,
    gap: space.xs,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: type.section,
    color: colors.ink,
  },
  rowSubtitle: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  checkButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkButtonPressed: {
    backgroundColor: colors.lime,
  },
  checkIcon: {
    fontFamily: fonts.bold,
    fontSize: type.title,
    color: colors.ink,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: `${colors.ink}88`,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  spinModalCard: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  modalTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
    textAlign: 'center',
  },
  spinPosterFrame: {
    ...outline,
    width: '100%',
    height: 260,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.cobalt,
  },
  spinInfo: {
    alignItems: 'center',
    gap: space.xs,
  },
  spinMovieTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
    textAlign: 'center',
  },
  spinActions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  flexChip: {
    flex: 1,
  },
  fullWidthChip: {
    width: '100%',
  },
  addModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.sm,
    gap: space.md,
  },
  searchBarWrap: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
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
  searchList: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    gap: space.md,
  },
});
