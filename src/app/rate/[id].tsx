import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Chip } from '../../components/Chip';
import { RatingTicket } from '../../components/RatingTicket';
import { useAuth } from '../../hooks/useAuth';
import { handleSwipeAction } from '../../lib/swipeActions';
import { colors, fonts, space, type } from '../../theme';

export default function RateScreen() {
  const { user } = useAuth();
  const { id, title, posterUrl, initialScore } = useLocalSearchParams<{
    id?: string;
    title?: string;
    posterUrl?: string;
    initialScore?: string;
  }>();
  const parsedInitial = Number(initialScore);
  const startingScore =
    Number.isFinite(parsedInitial) && parsedInitial >= 1 && parsedInitial <= 10
      ? parsedInitial
      : 8.5;
  const [score, setScore] = useState(startingScore);
  const handledRef = useRef(false);

  const movieTitle = title ?? 'Night Signal';
  const movieId = Number(id);

  const reportSeen = useCallback(
    (result: { skipped: false; score: number } | { skipped: true; score: null }) => {
      if (handledRef.current) return;
      handledRef.current = true;

      if (!user || !Number.isInteger(movieId)) return;

      if (result.skipped) {
        void handleSwipeAction({
          action: 'seen',
          skipped: true,
          score: null,
          userId: user.id,
          mediaType: 'movie',
          movieId,
          title: movieTitle,
        });
      } else {
        void handleSwipeAction({
          action: 'seen',
          skipped: false,
          score: result.score,
          userId: user.id,
          mediaType: 'movie',
          movieId,
          title: movieTitle,
        });
      }
    },
    [user, movieId, movieTitle],
  );

  const reportSeenRef = useRef(reportSeen);
  useEffect(() => {
    reportSeenRef.current = reportSeen;
  }, [reportSeen]);

  // If the modal is dismissed by swipe-down or hardware back, treat it as skipped.
  useFocusEffect(
    useCallback(() => {
      return () => {
        reportSeenRef.current({ skipped: true, score: null });
      };
    }, []),
  );

  const handleStamp = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    reportSeen({ skipped: false, score });
    router.back();
  };

  const handleSkip = () => {
    reportSeen({ skipped: true, score: null });
    router.back();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Your verdict
        </Text>
        <Chip label="Skip" onPress={handleSkip} />
      </View>

      <View style={styles.ticketArea}>
        <RatingTicket
          title={movieTitle}
          posterUrl={posterUrl}
          score={score}
          onChangeScore={setScore}
        />
      </View>

      <Chip
        label="Stamp it"
        variant="tangerine"
        onPress={handleStamp}
        style={styles.stampButton}
      />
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
  ticketArea: {
    flex: 1,
  },
  stampButton: {
    width: '100%',
  },
});
