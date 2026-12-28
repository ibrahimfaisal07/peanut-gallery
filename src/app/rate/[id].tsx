import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { colors, fonts, space, type } from '../../theme';

export default function RateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Rate</Text>
      {id ? <Text style={styles.subtitle}>{id}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
});
