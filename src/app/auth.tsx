import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Chip } from '../components/Chip';
import { useAuth } from '../hooks/useAuth';
import { colors, fonts, outline, radius, space, sticker, type } from '../theme';

type AuthMode = 'signup' | 'signin';

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export default function AuthScreen() {
  const { signUp, signIn } = useAuth();
  const [mode, setMode] = useState<AuthMode>('signup');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode) return;
    void Haptics.selectionAsync();
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    const trimmedUsername = username.trim().toLowerCase();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }
    if (
      mode === 'signup' &&
      trimmedUsername.length > 0 &&
      !USERNAME_PATTERN.test(trimmedUsername)
    ) {
      setErrorMessage(
        'Username must be 3–20 lowercase letters, numbers, or underscores.',
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      if (mode === 'signup') {
        const result = await signUp(
          trimmedEmail,
          password,
          trimmedUsername || undefined,
        );
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (result.needsEmailConfirmation) {
          setInfoMessage(
            'Account created! Check your email to confirm, then sign in.',
          );
          setMode('signin');
        }
      } else {
        await signIn(trimmedEmail, password);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Something went wrong.';
      setErrorMessage(message);
    } finally {
      setSubmitting(false);
    }
  };

  const isSignUp = mode === 'signup';
  const submitLabel = submitting
    ? isSignUp
      ? 'Creating account...'
      : 'Signing in...'
    : isSignUp
      ? 'Create account'
      : 'Sign in';

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.hero}>
            <Text style={styles.brand}>Peanut Gallery</Text>
            <Text style={styles.tagline}>
              Swipe, rate, and rank movies with friends.
            </Text>
          </View>

          <View style={styles.modeRow}>
            <Chip
              label="Sign up"
              selected={isSignUp}
              onPress={() => switchMode('signup')}
              disabled={submitting}
              style={styles.modeChip}
            />
            <Chip
              label="Sign in"
              selected={!isSignUp}
              onPress={() => switchMode('signin')}
              disabled={submitting}
              style={styles.modeChip}
            />
          </View>

          <View style={styles.card}>
            {isSignUp ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Username (optional)</Text>
                <TextInput
                  value={username}
                  onChangeText={(text) => setUsername(text.toLowerCase())}
                  placeholder="movie_buff"
                  placeholderTextColor={`${colors.ink}66`}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!submitting}
                  style={styles.input}
                />
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={`${colors.ink}66`}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                editable={!submitting}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="At least 6 characters"
                placeholderTextColor={`${colors.ink}66`}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                textContentType={isSignUp ? 'newPassword' : 'password'}
                editable={!submitting}
                onSubmitEditing={() => void handleSubmit()}
                returnKeyType="done"
                style={styles.input}
              />
            </View>

            {errorMessage ? (
              <View style={[styles.banner, styles.errorBanner]}>
                <Text style={styles.bannerText}>{errorMessage}</Text>
              </View>
            ) : null}

            {infoMessage ? (
              <View style={[styles.banner, styles.infoBanner]}>
                <Text style={styles.bannerText}>{infoMessage}</Text>
              </View>
            ) : null}

            <Chip
              label={submitLabel}
              variant={isSignUp ? 'tangerine' : 'lime'}
              onPress={() => void handleSubmit()}
              disabled={submitting}
              style={styles.submitButton}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.xl,
    gap: space.lg,
  },
  hero: {
    gap: space.sm,
  },
  brand: {
    fontFamily: fonts.display,
    fontSize: type.stat,
    color: colors.ink,
  },
  tagline: {
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  modeRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  modeChip: {
    flex: 1,
  },
  card: {
    ...sticker,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  field: {
    gap: space.xs,
  },
  fieldLabel: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
  input: {
    ...outline,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 48,
    fontFamily: fonts.body,
    fontSize: type.body,
    color: colors.ink,
  },
  banner: {
    ...outline,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  errorBanner: {
    backgroundColor: colors.tangerine,
  },
  infoBanner: {
    backgroundColor: colors.lime,
  },
  bannerText: {
    fontFamily: fonts.bold,
    fontSize: type.small,
    color: colors.ink,
  },
  submitButton: {
    width: '100%',
    marginTop: space.xs,
  },
});
