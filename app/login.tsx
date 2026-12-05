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
import { supabase } from '../lib/supabase';
import { colors } from '../lib/theme';

export default function Login() {
  const { session, loading, signIn, signUp } = useAuth();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // forgot: ask for the email; reset: enter the emailed code and a new password.
  const [mode, setMode] = useState<'signIn' | 'signUp' | 'forgot' | 'reset'>('signIn');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  // The code signs you in before the new password is saved; this keeps you on this
  // screen until it is, instead of jumping into the app.
  const [resetting, setResetting] = useState(false);

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator />
      </View>
    );
  }

  if (session && !resetting) {
    return <Redirect href="/" />;
  }

  const switchMode = (next: typeof mode) => {
    setError(null);
    setNotice(null);
    setMode(next);
  };

  const sendCode = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setError(t('login.errorEmail'));
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    const { error: sendError } = await supabase.auth.resetPasswordForEmail(trimmed);
    setSubmitting(false);
    if (sendError) {
      setError(friendlyAuthError(sendError.message, t));
      return;
    }
    // Supabase answers the same whether or not the email has an account.
    setCode('');
    setNewPassword('');
    setRepeatPassword('');
    setMode('reset');
    setNotice(t('login.codeSent'));
  };

  const saveNewPassword = async () => {
    setError(null);
    if (newPassword.length < 6) {
      setError(t('login.errorShortPassword'));
      return;
    }
    if (newPassword !== repeatPassword) {
      setError(t('login.errorPasswordsDiffer'));
      return;
    }
    setSubmitting(true);
    setResetting(true);
    // Already signed in by the code from an earlier try: only the password is left.
    if (!session) {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'recovery',
      });
      if (verifyError) {
        setSubmitting(false);
        setResetting(false);
        setError(friendlyAuthError(verifyError.message, t));
        return;
      }
    }
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    setSubmitting(false);
    if (updateError) {
      // Signed in, but the password wasn't saved: stay here so it can be tried again.
      setNotice(null);
      setError(friendlyAuthError(updateError.message, t));
      return;
    }
    setResetting(false);
  };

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
      <Text style={styles.subtitle}>
        {mode === 'signIn'
          ? t('login.signIn')
          : mode === 'signUp'
            ? t('login.signUp')
            : t('login.resetTitle')}
      </Text>

      {mode !== 'reset' && (
        <TextInput
          style={styles.input}
          placeholder={t('login.emailPlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
      )}

      {(mode === 'signIn' || mode === 'signUp') && (
        <TextInput
          style={styles.input}
          placeholder={t('login.passwordPlaceholder')}
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
      )}

      {mode === 'forgot' && <Text style={styles.help}>{t('login.forgotHelp')}</Text>}

      {mode === 'reset' && (
        <>
          {!session && (
            <TextInput
              style={styles.input}
              placeholder={t('login.codePlaceholder')}
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={10}
              value={code}
              onChangeText={setCode}
            />
          )}
          <TextInput
            style={styles.input}
            placeholder={t('login.newPasswordPlaceholder')}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <TextInput
            style={styles.input}
            placeholder={t('login.repeatPasswordPlaceholder')}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            value={repeatPassword}
            onChangeText={setRepeatPassword}
          />
        </>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable
        style={styles.button}
        onPress={mode === 'forgot' ? sendCode : mode === 'reset' ? saveNewPassword : handleSubmit}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={styles.buttonText}>
            {mode === 'signIn'
              ? t('login.signIn')
              : mode === 'signUp'
                ? t('login.signUp')
                : mode === 'forgot'
                  ? t('login.sendCode')
                  : t('login.savePassword')}
          </Text>
        )}
      </Pressable>

      {mode === 'signIn' && (
        <Text style={styles.link} onPress={() => switchMode('forgot')}>
          {t('login.forgotPrompt')}
        </Text>
      )}
      {mode === 'reset' && !session && (
        <Text style={styles.link} onPress={sendCode}>
          {t('login.resendCode')}
        </Text>
      )}
      {(mode === 'signIn' || mode === 'signUp') ? (
        <Text style={styles.link} onPress={() => switchMode(mode === 'signIn' ? 'signUp' : 'signIn')}>
          {mode === 'signIn' ? t('login.newUserPrompt') : t('login.hasAccountPrompt')}
        </Text>
      ) : !session ? (
        <Text style={styles.link} onPress={() => switchMode('signIn')}>
          {t('login.backToSignIn')}
        </Text>
      ) : null}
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
  if (m.includes('expired') || m.includes('invalid') && (m.includes('token') || m.includes('otp'))) return t('login.errorCode');
  if (m.includes('should be different')) return t('login.errorSamePassword');
  if (m.includes('not authorized')) return t('login.errorEmailNotAllowed');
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
  help: {
    color: colors.textMuted,
    textAlign: 'center',
  },
  notice: {
    color: colors.success,
    textAlign: 'center',
  },
  link: {
    marginTop: 16,
    color: colors.favorite,
  },
});
