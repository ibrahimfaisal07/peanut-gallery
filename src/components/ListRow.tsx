import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, fonts, outline, radius, space, sticker, type } from '../theme';

export interface ListRowProps {
  rank: number;
  title: string;
  subtitle?: string | null;
  posterUrl?: string | null;
  score: number;
  onPress?: () => void;
  onLongPress?: () => void;
}

function formatScore(score: number): string {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

export function ListRow({
  rank,
  title,
  subtitle,
  posterUrl,
  score,
  onPress,
  onLongPress,
}: ListRowProps) {
  const rankSubtitle = subtitle ? `${rank} · ${subtitle}` : `#${rank}`;

  const handlePress = () => {
    if (!onPress) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const handleLongPress = () => {
    if (!onLongPress) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onLongPress();
  };

  const isInteractive = Boolean(onPress || onLongPress);

  return (
    <Pressable
      onPress={onPress ? handlePress : undefined}
      onLongPress={onLongPress ? handleLongPress : undefined}
      disabled={!isInteractive}
      accessibilityRole={isInteractive ? 'button' : 'text'}
      accessibilityLabel={`${rank}. ${title}, rated ${formatScore(score)} out of 10`}
      style={({ pressed }) => [
        styles.row,
        pressed && isInteractive && styles.rowPressed,
      ]}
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

      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {rankSubtitle}
        </Text>
      </View>

      <Text style={styles.score}>{formatScore(score)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  meta: {
    flex: 1,
    gap: space.xs,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: type.section,
    color: colors.ink,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: type.small,
    color: colors.ink,
  },
  score: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
});
