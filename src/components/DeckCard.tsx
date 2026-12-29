import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import type { DeckAccent } from '../types/database';
import { colors, fonts, outline, radius, space, sticker, type } from '../theme';

export interface DeckCardProps {
  title: string;
  subtitle?: string | null;
  accent: DeckAccent;
  posterUrls: readonly string[];
  totalCards?: number;
  swipedCards?: number;
  layout?: 'wide' | 'grid';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

const ACCENT_BG: Record<DeckAccent, string> = {
  cobalt: colors.cobalt,
  lime: colors.lime,
  tangerine: colors.tangerine,
  surface: colors.bg,
};

export function DeckCard({
  title,
  subtitle,
  accent,
  posterUrls,
  totalCards,
  swipedCards = 0,
  layout = 'grid',
  onPress,
  style,
}: DeckCardProps) {
  const isWide = layout === 'wide';
  const hasCount = typeof totalCards === 'number' && totalCards > 0;
  const progressRatio = hasCount
    ? Math.max(0, Math.min(1, swipedCards / totalCards))
    : 0;

  const countLabel = hasCount
    ? swipedCards > 0
      ? `${swipedCards} / ${totalCards}`
      : `${totalCards} cards`
    : subtitle ?? '';

  const handlePress = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.cardPressed,
        style,
      ]}
    >
      <View
        style={[
          styles.banner,
          isWide ? styles.bannerWide : styles.bannerGrid,
          { backgroundColor: ACCENT_BG[accent] },
        ]}
      >
        {posterUrls.length > 0 ? (
          <View style={styles.posterStrip}>
            {posterUrls.map((uri) => (
              <Image
                key={uri}
                source={{ uri }}
                style={styles.posterSlice}
                resizeMode="cover"
              />
            ))}
          </View>
        ) : null}
      </View>

      {isWide ? (
        <View style={styles.wideFooter}>
          <View style={styles.wideTitleRow}>
            <Text style={styles.wideTitle} numberOfLines={1}>
              {title}
            </Text>
            {countLabel ? (
              <Text style={styles.countText}>{countLabel}</Text>
            ) : null}
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progressRatio * 100)}%` },
              ]}
            />
          </View>
        </View>
      ) : (
        <View style={styles.gridFooter}>
          <Text style={styles.gridTitle} numberOfLines={2}>
            {title}
          </Text>
          {countLabel ? (
            <Text style={styles.countText} numberOfLines={1}>
              {countLabel}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  cardPressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  banner: {
    ...outline,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  bannerWide: {
    height: 148,
  },
  bannerGrid: {
    height: 112,
  },
  posterStrip: {
    flex: 1,
    flexDirection: 'row',
    gap: 2,
    backgroundColor: colors.ink,
  },
  posterSlice: {
    flex: 1,
    height: '100%',
  },
  wideFooter: {
    gap: space.sm,
  },
  wideTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  wideTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: type.section,
    color: colors.ink,
  },
  gridFooter: {
    gap: space.xs,
  },
  gridTitle: {
    fontFamily: fonts.bold,
    fontSize: type.section,
    color: colors.ink,
  },
  countText: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  progressTrack: {
    ...outline,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.cobalt,
  },
});
