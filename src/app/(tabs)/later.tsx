import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space, type } from '../../theme';

export default function LaterScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Later</Text>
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
