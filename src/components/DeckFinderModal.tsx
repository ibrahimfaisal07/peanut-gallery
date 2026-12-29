import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Chip } from './Chip';
import {
  getPosterUrl,
  searchCompanies,
  searchPeople,
  type TmdbCompanySearchResult,
  type TmdbPersonSearchResult,
} from '../lib/tmdb';
import {
  colors,
  fonts,
  outline,
  radius,
  space,
  sticker,
  type,
} from '../theme';

export type DeckFinderMode = 'director' | 'actor' | 'studio';

export interface DeckFinderModalProps {
  mode: DeckFinderMode | null;
  onClose: () => void;
  onSelectDeck: (slug: string, title: string) => void;
}

const MODE_COPY: Record<
  DeckFinderMode,
  { title: string; placeholder: string; emptyHint: string }
> = {
  director: {
    title: 'Find a director',
    placeholder: 'Search any director (Fincher, Bong Joon-ho...)',
    emptyHint: 'Type any director name to open a deck of movies they directed.',
  },
  actor: {
    title: 'Find an actor',
    placeholder: 'Search any actor (Zendaya, Brad Pitt...)',
    emptyHint: 'Type any actor name to open a deck of their movies.',
  },
  studio: {
    title: 'Find a studio',
    placeholder: 'Search any studio (Warner Bros, Universal...)',
    emptyHint: 'Type any movie studio to swipe through their catalog.',
  },
};

export function DeckFinderModal({
  mode,
  onClose,
  onSelectDeck,
}: DeckFinderModalProps) {
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<TmdbPersonSearchResult[]>([]);
  const [companies, setCompanies] = useState<TmdbCompanySearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mode) {
      setQuery('');
      setPeople([]);
      setCompanies([]);
      setError(null);
      setLoading(false);
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setPeople([]);
      setCompanies([]);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      if (mode === 'studio') {
        void searchCompanies(trimmed)
          .then((res) => {
            if (!cancelled) setCompanies(res);
          })
          .catch((err) => {
            if (!cancelled) {
              setError(err instanceof Error ? err.message : 'Search failed.');
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      } else {
        void searchPeople(trimmed)
          .then((res) => {
            if (!cancelled) {
              const preferredDept = mode === 'director' ? 'Directing' : 'Acting';
              const sorted = [...res].sort((a, b) => {
                const aMatch = a.known_for_department === preferredDept ? 0 : 1;
                const bMatch = b.known_for_department === preferredDept ? 0 : 1;
                return aMatch - bMatch;
              });
              setPeople(sorted);
            }
          })
          .catch((err) => {
            if (!cancelled) {
              setError(err instanceof Error ? err.message : 'Search failed.');
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, query]);

  if (!mode) return null;

  const copy = MODE_COPY[mode];

  const handlePick = (slug: string, title: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
    onSelectDeck(slug, title);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{copy.title}</Text>
            <Chip label="Done" onPress={onClose} />
          </View>

          <View style={styles.searchWrap}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={copy.placeholder}
              placeholderTextColor={`${colors.ink}66`}
              autoFocus
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
              style={styles.searchInput}
            />
          </View>

          <ScrollView
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
          >
            {loading ? (
              <View style={styles.statusCard}>
                <ActivityIndicator size="large" color={colors.cobalt} />
                <Text style={styles.statusBody}>Searching TMDB...</Text>
              </View>
            ) : error ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusBody}>{error}</Text>
              </View>
            ) : query.trim().length < 2 ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusBody}>{copy.emptyHint}</Text>
              </View>
            ) : mode === 'studio' ? (
              companies.length === 0 ? (
                <View style={styles.statusCard}>
                  <Text style={styles.statusBody}>No studios found.</Text>
                </View>
              ) : (
                companies.map((company) => (
                  <Pressable
                    key={company.id}
                    onPress={() =>
                      handlePick(`studio-${company.id}`, company.name)
                    }
                    style={({ pressed }) => [
                      styles.row,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={styles.studioBadge}>
                      <Text style={styles.studioBadgeText}>
                        {company.name.slice(0, 2).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.meta}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {company.name}
                      </Text>
                      {company.origin_country ? (
                        <Text style={styles.rowSubtitle}>
                          {company.origin_country}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.arrow}>→</Text>
                  </Pressable>
                ))
              )
            ) : people.length === 0 ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusBody}>No people found.</Text>
              </View>
            ) : (
              people.map((person) => {
                const photoUrl = getPosterUrl(person.profile_path, 'w342');
                const prefix = mode === 'director' ? 'director' : 'actor';

                return (
                  <Pressable
                    key={person.id}
                    onPress={() =>
                      handlePick(`${prefix}-${person.id}`, person.name)
                    }
                    style={({ pressed }) => [
                      styles.row,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={styles.avatarFrame}>
                      {photoUrl ? (
                        <Image
                          source={{ uri: photoUrl }}
                          style={styles.avatarImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.avatarPlaceholder} />
                      )}
                    </View>
                    <View style={styles.meta}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {person.name}
                      </Text>
                      {person.known_for_department ? (
                        <Text style={styles.rowSubtitle}>
                          {person.known_for_department}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.arrow}>→</Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.sm,
    gap: space.md,
  },
  headerTitle: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  searchWrap: {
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
  list: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    gap: space.sm,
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
  rowPressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  avatarFrame: {
    ...outline,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.cobalt,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    flex: 1,
    backgroundColor: colors.cobalt,
  },
  studioBadge: {
    ...outline,
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioBadgeText: {
    fontFamily: fonts.display,
    fontSize: type.small,
    color: colors.ink,
  },
  meta: {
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
  arrow: {
    fontFamily: fonts.display,
    fontSize: type.section,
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
  statusBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'center',
  },
});
