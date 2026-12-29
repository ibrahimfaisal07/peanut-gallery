import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { colors, fonts, outline, radius, space, sticker, type } from '../theme';

const MIN_SCORE = 1;
const MAX_SCORE = 10;
const STEP = 0.5;
const TOTAL_STEPS = (MAX_SCORE - MIN_SCORE) / STEP;
const THUMB_SIZE = 28;

export interface RatingTicketProps {
  title: string;
  posterUrl?: string | null;
  score: number;
  onChangeScore: (nextScore: number) => void;
}

function getVerdictLabel(score: number): string {
  if (score >= 9.5) return 'All-timer';
  if (score >= 8.5) return 'Would watch again';
  if (score >= 7.0) return 'Really good';
  if (score >= 5.5) return 'Pretty decent';
  if (score >= 4.0) return 'Kind of mid';
  if (score >= 2.5) return 'Rough watch';
  return 'Never again';
}

function formatScore(score: number): string {
  return score === MAX_SCORE ? '10' : score.toFixed(1);
}

function xToScore(x: number, width: number): number {
  if (width <= 0) return MIN_SCORE;
  const clampedRatio = Math.max(0, Math.min(1, x / width));
  const stepIndex = Math.round(clampedRatio * TOTAL_STEPS);
  return MIN_SCORE + stepIndex * STEP;
}

export function RatingTicket({
  title,
  posterUrl,
  score,
  onChangeScore,
}: RatingTicketProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const lastScoreRef = useRef(score);
  const onChangeRef = useRef(onChangeScore);

  useEffect(() => {
    lastScoreRef.current = score;
  }, [score]);

  useEffect(() => {
    onChangeRef.current = onChangeScore;
  }, [onChangeScore]);

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    trackWidthRef.current = width;
    setTrackWidth(width);
  };

  const panGesture = useMemo(() => {
    const updateFromX = (x: number) => {
      const next = xToScore(x, trackWidthRef.current);
      if (next !== lastScoreRef.current) {
        lastScoreRef.current = next;
        void Haptics.selectionAsync();
        onChangeRef.current(next);
      }
    };

    return Gesture.Pan()
      .minDistance(0)
      .runOnJS(true)
      .onBegin((event) => {
        updateFromX(event.x);
      })
      .onUpdate((event) => {
        updateFromX(event.x);
      });
  }, []);

  const progress = Math.max(
    0,
    Math.min(1, (score - MIN_SCORE) / (MAX_SCORE - MIN_SCORE)),
  );
  const fillWidth = trackWidth * progress;
  const thumbLeft = Math.max(
    0,
    Math.min(trackWidth - THUMB_SIZE, fillWidth - THUMB_SIZE / 2),
  );

  return (
    <View style={styles.card}>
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

      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>

      <View style={styles.divider} />

      <View style={styles.scoreSection}>
        <View style={styles.scoreRow}>
          <Text
            style={styles.scoreValue}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatScore(score)}
          </Text>
          <Text style={styles.scoreMax}>/ 10</Text>
        </View>

        <GestureDetector gesture={panGesture}>
          <View
            style={styles.sliderHitArea}
            onLayout={handleTrackLayout}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Movie score"
            accessibilityValue={{ min: MIN_SCORE, max: MAX_SCORE, now: score }}
          >
            <View style={styles.sliderTrack}>
              <View style={[styles.sliderFill, { width: fillWidth }]} />
            </View>
            {trackWidth > 0 ? (
              <View style={[styles.sliderThumb, { left: thumbLeft }]} />
            ) : null}
          </View>
        </GestureDetector>

        <Text style={styles.verdict}>{getVerdictLabel(score)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...sticker,
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
  },
  posterFrame: {
    ...outline,
    flex: 1,
    minHeight: 160,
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
  title: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  divider: {
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
    borderStyle: 'dashed',
  },
  scoreSection: {
    gap: space.sm,
    alignItems: 'center',
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: space.sm,
    width: '100%',
  },
  scoreValue: {
    fontFamily: fonts.display,
    fontSize: type.hero,
    color: colors.cobalt,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  scoreMax: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  sliderHitArea: {
    width: '100%',
    height: 44,
    justifyContent: 'center',
  },
  sliderTrack: {
    ...outline,
    width: '100%',
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
    backgroundColor: colors.cobalt,
  },
  sliderThumb: {
    ...outline,
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.cobalt,
  },
  verdict: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
});
