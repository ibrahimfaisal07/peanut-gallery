import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, radius, space, sticker, type } from '../theme';

export type ChipVariant = 'default' | 'lime' | 'tangerine' | 'cobalt';

export interface ChipProps {
  label: string;
  variant?: ChipVariant;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const variantColors: Record<ChipVariant, { bg: string; text: string }> = {
  default: { bg: colors.surface, text: colors.ink },
  lime: { bg: colors.lime, text: colors.ink },
  tangerine: { bg: colors.tangerine, text: colors.ink },
  cobalt: { bg: colors.cobalt, text: colors.surface },
};

export function Chip({
  label,
  variant = 'default',
  selected = false,
  onPress,
  disabled = false,
  style,
}: ChipProps) {
  const activeVariant: ChipVariant = selected ? 'lime' : variant;
  const palette = variantColors[activeVariant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: palette.bg },
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    ...sticker,
    borderRadius: radius.pill,
    minHeight: 44,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: `1px 1px 0px ${colors.ink}`,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: type.body,
  },
});
