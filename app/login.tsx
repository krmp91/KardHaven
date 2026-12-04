import { Redirect } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../lib/AuthProvider';
import { useLanguage } from '../lib/i18n';
import { colors } from '../lib/theme';

export default function Login() {
  const { session, loading, signIn, signUp } = useAuth();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator />
      </View>
    );
  }

  if (session) {
    return <Redirect href="/" />;
  }

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    const result = mode === 'signIn' ? await signIn(email, password) : await signUp(email, password);
    setSubmitting(false);
    if (result.error) {
      setError(friendlyAuthError(result.error, t));
    } else if (mode === 'signUp') {
      setError(t('login.confirmEmailNotice'));
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>KardHaven</Text>
      <Text style={styles.subtitle}>{mode === 'signIn' ? t('login.signIn') : t('login.signUp')}</Text>

      <TextInput
        style={styles.input}
        placeholder={t('login.emailPlaceholder')}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        style={styles.input}
        placeholder={t('login.passwordPlaceholder')}
        placeholderTextColor={colors.textMuted}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.button} onPress={handleSubmit} disabled={submitting}>
        {submitting ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={styles.buttonText}>{mode === 'signIn' ? t('login.signIn') : t('login.signUp')}</Text>
        )}
      </Pressable>

      <Text
        style={styles.link}
        onPress={() => {
          setError(null);
          setMode(mode === 'signIn' ? 'signUp' : 'signIn');
        }}
      >
        {mode === 'signIn' ? t('login.newUserPrompt') : t('login.hasAccountPrompt')}
      </Text>
    </View>
  );
}

// Supabase's sign-in errors are English sentences; show the common ones in the app's
// language, and anything else as it came.
function friendlyAuthError(message: string, t: (key: string) => string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return t('login.errorCredentials');
  if (m.includes('email not confirmed')) return t('login.errorNotConfirmed');
  if (m.includes('already registered') || m.includes('already been registered')) return t('login.errorExists');
  if (m.includes('password should be at least')) return t('login.errorShortPassword');
  if (m.includes('invalid format') || m.includes('email address') && m.includes('invalid')) return t('login.errorEmail');
  if (m.includes('for security purposes') || m.includes('rate limit')) return t('login.errorRateLimit');
  if (m.includes('network request failed') || m.includes('fetch')) return t('login.errorNetwork');
  return message;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    color: colors.textMuted,
    marginBottom: 12,
  },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  button: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: {
    color: colors.onAccent,
    fontWeight: '700',
  },
  error: {
    color: colors.warning,
    textAlign: 'center',
  },
  link: {
    marginTop: 16,
    color: colors.favorite,
  },
});
