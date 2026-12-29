import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { Dimensions, Image, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { colors, fonts, outline, radius, space, sticker, type } from '../theme';

export type SwipeDirection = 'seen' | 'havent' | 'later';

export interface SwipeCardHandle {
  swipe: (direction: SwipeDirection) => void;
}

export interface SwipeCardProps {
  title: string;
  subtitle: string;
  posterUrl?: string | null;
  friendsSeenCount?: number;
  voteAverage?: number;
  voteCount?: number;
  overview?: string;
  isTop?: boolean;
  dragProgress?: SharedValue<number>;
  onSwipe?: (direction: SwipeDirection) => void;
}

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SWIPE_X_THRESHOLD = 110;
const SWIPE_Y_THRESHOLD = 100;
const VELOCITY_THRESHOLD = 750;
const MAX_TILT_DEG = 8;

const SPRING_CONFIG = {
  damping: 18,
  stiffness: 220,
  mass: 0.9,
} as const;

function formatVoteCount(count: number | undefined): string {
  if (!count || count <= 0) return '';
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}k votes`;
  }
  return `${count} votes`;
}

function getDominantDirection(tx: number, ty: number): SwipeDirection | null {
  'worklet';
  if (ty < -20 && Math.abs(ty) > Math.abs(tx) * 1.15) {
    return 'later';
  }
  if (tx > 12) return 'seen';
  if (tx < -12) return 'havent';
  return null;
}

function getCommittedDirection(
  tx: number,
  ty: number,
  vx: number,
  vy: number,
): SwipeDirection | null {
  'worklet';
  const isUp =
    (ty <= -SWIPE_Y_THRESHOLD || (vy <= -VELOCITY_THRESHOLD && ty < -40)) &&
    Math.abs(ty) > Math.abs(tx) * 0.9;
  if (isUp) return 'later';

  if (tx >= SWIPE_X_THRESHOLD || (vx >= VELOCITY_THRESHOLD && tx > 40)) {
    return 'seen';
  }
  if (tx <= -SWIPE_X_THRESHOLD || (vx <= -VELOCITY_THRESHOLD && tx < -40)) {
    return 'havent';
  }
  return null;
}

function triggerSelectionHaptic() {
  void Haptics.selectionAsync();
}

function triggerCommitHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export const SwipeCard = forwardRef<SwipeCardHandle, SwipeCardProps>(
  function SwipeCard(
    {
      title,
      subtitle,
      posterUrl,
      friendsSeenCount = 0,
      voteAverage,
      voteCount,
      overview,
      isTop = true,
      dragProgress,
      onSwipe,
    },
    ref,
  ) {
    const reducedMotion = useReducedMotion();
    const translateX = useSharedValue(0);
    const translateY = useSharedValue(0);
    const flipProgress = useSharedValue(0);
    const isDismissing = useSharedValue(false);
    const activeThreshold = useSharedValue<SwipeDirection | null>(null);
    const onSwipeRef = useRef(onSwipe);

    useEffect(() => {
      onSwipeRef.current = onSwipe;
    }, [onSwipe]);

    const friendsLabel =
      friendsSeenCount === 1
        ? '1 friend seen it'
        : `${friendsSeenCount} friends seen it`;

    const hasScore = typeof voteAverage === 'number' && voteAverage > 0;
    const scoreText = hasScore ? voteAverage.toFixed(1) : '—';
    const votesLabel = formatVoteCount(voteCount);
    const descriptionText =
      overview && overview.trim().length > 0
        ? overview.trim()
        : 'No description available for this movie yet.';

    const finishSwipe = useCallback((direction: SwipeDirection) => {
      onSwipeRef.current?.(direction);
    }, []);

    const flyOff = (direction: SwipeDirection) => {
      'worklet';
      if (isDismissing.value) return;
      isDismissing.value = true;
      scheduleOnRN(triggerCommitHaptic);

      const duration = reducedMotion ? 120 : 220;
      const targetX =
        direction === 'seen'
          ? SCREEN_WIDTH * 1.35
          : direction === 'havent'
            ? -SCREEN_WIDTH * 1.35
            : 0;
      const targetY =
        direction === 'later' ? -SCREEN_HEIGHT * 0.95 : translateY.value * 0.5;

      if (dragProgress) {
        dragProgress.value = withTiming(1, { duration });
      }

      if (direction === 'later') {
        translateX.value = withTiming(targetX, { duration });
        translateY.value = withTiming(targetY, { duration }, (finished) => {
          if (finished) {
            scheduleOnRN(finishSwipe, direction);
          }
        });
      } else {
        translateY.value = withTiming(targetY, { duration });
        translateX.value = withTiming(targetX, { duration }, (finished) => {
          if (finished) {
            scheduleOnRN(finishSwipe, direction);
          }
        });
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        swipe: (direction: SwipeDirection) => {
          if (!isTop) return;
          scheduleOnUI(flyOff, direction);
        },
      }),
      [isTop, reducedMotion, finishSwipe],
    );

    const composedGesture = useMemo(() => {
      const panGesture = Gesture.Pan()
        .enabled(isTop)
        .minDistance(10)
        .onUpdate((event) => {
          if (isDismissing.value) return;

          translateX.value = event.translationX;
          translateY.value = event.translationY;

          const progress = Math.min(
            1,
            Math.max(
              Math.abs(event.translationX) / SWIPE_X_THRESHOLD,
              Math.max(0, -event.translationY) / SWIPE_Y_THRESHOLD,
            ),
          );
          if (dragProgress) {
            dragProgress.value = progress;
          }

          const committed = getCommittedDirection(
            event.translationX,
            event.translationY,
            0,
            0,
          );
          if (committed !== activeThreshold.value) {
            activeThreshold.value = committed;
            if (committed !== null) {
              scheduleOnRN(triggerSelectionHaptic);
            }
          }
        })
        .onEnd((event) => {
          if (isDismissing.value) return;
          activeThreshold.value = null;

          const committed = getCommittedDirection(
            event.translationX,
            event.translationY,
            event.velocityX,
            event.velocityY,
          );

          if (committed) {
            flyOff(committed);
            return;
          }

          if (reducedMotion) {
            translateX.value = withTiming(0, { duration: 120 });
            translateY.value = withTiming(0, { duration: 120 });
            if (dragProgress) {
              dragProgress.value = withTiming(0, { duration: 120 });
            }
          } else {
            translateX.value = withSpring(0, SPRING_CONFIG);
            translateY.value = withSpring(0, SPRING_CONFIG);
            if (dragProgress) {
              dragProgress.value = withSpring(0, SPRING_CONFIG);
            }
          }
        });

      const tapGesture = Gesture.Tap()
        .enabled(isTop)
        .maxDistance(10)
        .onEnd((_event, success) => {
          if (!success || isDismissing.value) return;
          const next = flipProgress.value > 0.5 ? 0 : 1;
          scheduleOnRN(triggerSelectionHaptic);
          flipProgress.value = withTiming(next, {
            duration: reducedMotion ? 100 : 320,
          });
        });

      return Gesture.Exclusive(panGesture, tapGesture);
    }, [isTop, reducedMotion, dragProgress, finishSwipe]);

    const cardContainerStyle = useAnimatedStyle(() => {
      if (!isTop) {
        const progress = dragProgress ? dragProgress.value : 0;
        const scale = interpolate(
          progress,
          [0, 1],
          [0.95, 1],
          Extrapolation.CLAMP,
        );
        const offsetY = interpolate(
          progress,
          [0, 1],
          [10, 0],
          Extrapolation.CLAMP,
        );
        return {
          transform: [{ translateY: offsetY }, { scale }],
        };
      }

      const rotateDeg = reducedMotion
        ? 0
        : interpolate(
            translateX.value,
            [-SWIPE_X_THRESHOLD * 1.5, SWIPE_X_THRESHOLD * 1.5],
            [-MAX_TILT_DEG, MAX_TILT_DEG],
            Extrapolation.CLAMP,
          );

      return {
        transform: [
          { translateX: translateX.value },
          { translateY: translateY.value },
          { rotate: `${rotateDeg}deg` },
        ],
      };
    }, [isTop, reducedMotion]);

    const frontFaceStyle = useAnimatedStyle(() => {
      const rotateY = reducedMotion
        ? 0
        : interpolate(
            flipProgress.value,
            [0, 1],
            [0, 180],
            Extrapolation.CLAMP,
          );
      return {
        opacity: flipProgress.value < 0.5 ? 1 : 0,
        transform: [{ perspective: 1200 }, { rotateY: `${rotateY}deg` }],
      };
    }, [reducedMotion]);

    const backFaceStyle = useAnimatedStyle(() => {
      const rotateY = reducedMotion
        ? 0
        : interpolate(
            flipProgress.value,
            [0, 1],
            [180, 360],
            Extrapolation.CLAMP,
          );
      return {
        opacity: flipProgress.value >= 0.5 ? 1 : 0,
        transform: [{ perspective: 1200 }, { rotateY: `${rotateY}deg` }],
      };
    }, [reducedMotion]);

    const seenStampStyle = useAnimatedStyle(() => {
      const dir = getDominantDirection(translateX.value, translateY.value);
      const opacity =
        isTop && dir === 'seen'
          ? interpolate(
              translateX.value,
              [20, SWIPE_X_THRESHOLD],
              [0, 1],
              Extrapolation.CLAMP,
            )
          : 0;
      return { opacity };
    }, [isTop]);

    const haventStampStyle = useAnimatedStyle(() => {
      const dir = getDominantDirection(translateX.value, translateY.value);
      const opacity =
        isTop && dir === 'havent'
          ? interpolate(
              -translateX.value,
              [20, SWIPE_X_THRESHOLD],
              [0, 1],
              Extrapolation.CLAMP,
            )
          : 0;
      return { opacity };
    }, [isTop]);

    const laterStampStyle = useAnimatedStyle(() => {
      const dir = getDominantDirection(translateX.value, translateY.value);
      const opacity =
        isTop && dir === 'later'
          ? interpolate(
              -translateY.value,
              [24, SWIPE_Y_THRESHOLD],
              [0, 1],
              Extrapolation.CLAMP,
            )
          : 0;
      return { opacity };
    }, [isTop]);

    return (
      <GestureDetector gesture={composedGesture}>
        <Animated.View
          pointerEvents={isTop ? 'auto' : 'none'}
          style={[styles.wrapper, cardContainerStyle]}
        >
          {/* Front face: poster + title + subtitle */}
          <Animated.View style={[styles.card, frontFaceStyle]}>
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

              <Animated.View
                pointerEvents="none"
                style={[styles.stamp, styles.seenStamp, seenStampStyle]}
              >
                <Text style={styles.stampText}>Seen →</Text>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={[styles.stamp, styles.haventStamp, haventStampStyle]}
              >
                <Text style={styles.stampText}>← Haven't</Text>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={[styles.stamp, styles.laterStamp, laterStampStyle]}
              >
                <Text style={styles.stampText}>↑ Later</Text>
              </Animated.View>
            </View>

            <View style={styles.meta}>
              <Text style={styles.title} numberOfLines={2}>
                {title}
              </Text>
              <View style={styles.subtitleRow}>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
                <Text style={styles.flipHint}>Tap for info</Text>
              </View>
              {friendsSeenCount > 0 ? (
                <View style={styles.friendsBadge}>
                  <Text style={styles.friendsBadgeText}>{friendsLabel}</Text>
                </View>
              ) : null}
            </View>
          </Animated.View>

          {/* Back face: TMDB crowd score + quick plot overview */}
          <Animated.View style={[styles.card, styles.backCard, backFaceStyle]}>
            <View style={styles.backHeader}>
              <Text style={styles.backTitle} numberOfLines={2}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.subtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>

            <View style={styles.scoreBox}>
              <View style={styles.scoreLabelCol}>
                <Text style={styles.scoreBoxLabel}>TMDB score</Text>
                {votesLabel ? (
                  <Text style={styles.scoreBoxVotes}>{votesLabel}</Text>
                ) : null}
              </View>
              <View style={styles.scoreValueRow}>
                <Text style={styles.scoreNumber}>{scoreText}</Text>
                <Text style={styles.scoreOutOf}>/ 10</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.overviewBlock}>
              <Text style={styles.overviewHeading}>About</Text>
              <Text style={styles.overviewBody} numberOfLines={10}>
                {descriptionText}
              </Text>
            </View>

            <View style={styles.backFooter}>
              <View style={styles.flipBackPill}>
                <Text style={styles.flipBackText}>Tap to flip back</Text>
              </View>
            </View>

            <Animated.View
              pointerEvents="none"
              style={[styles.stamp, styles.seenStamp, seenStampStyle]}
            >
              <Text style={styles.stampText}>Seen →</Text>
            </Animated.View>

            <Animated.View
              pointerEvents="none"
              style={[styles.stamp, styles.haventStamp, haventStampStyle]}
            >
              <Text style={styles.stampText}>← Haven't</Text>
            </Animated.View>

            <Animated.View
              pointerEvents="none"
              style={[styles.stamp, styles.laterStamp, laterStampStyle]}
            >
              <Text style={styles.stampText}>↑ Later</Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    );
  },
);

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    inset: 0,
  },
  card: {
    ...sticker,
    position: 'absolute',
    inset: 0,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.md,
    backfaceVisibility: 'hidden',
  },
  backCard: {
    padding: space.lg,
    justifyContent: 'space-between',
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
  stamp: {
    ...sticker,
    position: 'absolute',
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  seenStamp: {
    top: space.md,
    left: space.md,
    backgroundColor: colors.lime,
    transform: [{ rotate: '-6deg' }],
  },
  haventStamp: {
    top: space.md,
    right: space.md,
    backgroundColor: colors.tangerine,
    transform: [{ rotate: '6deg' }],
  },
  laterStamp: {
    bottom: space.md,
    alignSelf: 'center',
    backgroundColor: colors.surface,
  },
  stampText: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  meta: {
    gap: space.xs,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  subtitle: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  flipHint: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.cobalt,
  },
  friendsBadge: {
    ...sticker,
    alignSelf: 'flex-start',
    backgroundColor: colors.lime,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    marginTop: space.xs,
  },
  friendsBadgeText: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
  backHeader: {
    gap: space.xs,
  },
  backTitle: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  scoreBox: {
    ...sticker,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.lime,
    borderRadius: radius.md,
    padding: space.md,
  },
  scoreLabelCol: {
    gap: space.xs,
  },
  scoreBoxLabel: {
    fontFamily: fonts.bold,
    fontSize: type.section,
    color: colors.ink,
  },
  scoreBoxVotes: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  scoreValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.xs,
  },
  scoreNumber: {
    fontFamily: fonts.display,
    fontSize: type.stat,
    color: colors.cobalt,
    fontVariant: ['tabular-nums'],
  },
  scoreOutOf: {
    fontFamily: fonts.bold,
    fontSize: type.body,
    color: colors.ink,
  },
  divider: {
    borderBottomWidth: 2,
    borderBottomColor: colors.ink,
    borderStyle: 'dashed',
  },
  overviewBlock: {
    flex: 1,
    gap: space.sm,
  },
  overviewHeading: {
    fontFamily: fonts.display,
    fontSize: type.section,
    color: colors.ink,
  },
  overviewBody: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
    lineHeight: 22,
  },
  backFooter: {
    alignItems: 'center',
  },
  flipBackPill: {
    ...outline,
    backgroundColor: colors.bg,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  flipBackText: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
});
