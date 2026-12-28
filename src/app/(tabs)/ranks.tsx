import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space, type } from '../../theme';

export default function RanksScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Ranks</Text>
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
  },
  title: {
    fontFamily: fonts.display,
    fontSize: type.title,
    color: colors.ink,
  },
});
