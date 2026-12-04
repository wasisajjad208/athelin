import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AthlenLogo } from '../src/components/AthlenLogo';
import { useAuth } from '../src/auth';
import { colors, radius, spacing, type, shadow, fonts } from '../src/theme';

const LOGO = 'https://customer-assets.emergentagent.com/job_trainer-connect-87/artifacts/l5whbfph_3.png';

export default function Login() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (!email.trim() || password.length < 1) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      const u = await signIn(email.trim(), password);
      if (u.rules_acceptance_required) router.replace('/rules');
      else if (u.role === 'admin') router.replace('/admin');
      else if (u.role === 'trainer' && !u.trainer_profile_complete) router.replace('/onboarding');
      else router.replace('/(tabs)/home');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={styles.container}>
            <Pressable onPress={() => router.back()} style={styles.backBtn} testID="login-back">
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>

            <View style={styles.logoWrap} testID="login-logo">
              <AthlenLogo size={180} />
            </View>

            <Text style={styles.h1}>Welcome back.</Text>
            <Text style={styles.sub}>Log in to continue your Athlen journey.</Text>

            <Text style={styles.label}>Email</Text>
            <TextInput
              testID="login-email"
              value={email}
              onChangeText={setEmail}
              placeholder="yourname@gmail.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
            <Text style={styles.label}>Password</Text>
            <View style={styles.pwWrap}>
              <TextInput
                testID="login-password"
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPw}
                style={styles.pwInput}
              />
              <Pressable
                testID="login-toggle-pw"
                onPress={() => setShowPw((v) => !v)}
                hitSlop={20}
                style={styles.eye}
              >
                <Ionicons
                  name={showPw ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color={colors.text}
                />
                <Text style={styles.eyeLabel}>{showPw ? 'Hide' : 'Show'}</Text>
              </Pressable>
            </View>
            <Pressable
              testID="login-submit"
              disabled={loading}
              onPress={submit}
              style={({ pressed }) => [
                styles.cta,
                pressed && { transform: [{ scale: 0.97 }] },
                loading && { opacity: 0.7 },
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.ctaText}>Log In</Text>
              )}
            </Pressable>
            {!!error && <Text testID="login-error" accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Pressable
              testID="login-forgot"
              onPress={() => router.push('/forgot-password')}
              style={{ paddingVertical: 12, alignItems: 'center' }}
            >
              <Text style={styles.forgotLink}>Forgot your password?</Text>
            </Pressable>
            <Pressable onPress={() => router.replace('/signup')} testID="login-goto-signup">
              <Text style={styles.alt}>
                New to Athlen? <Text style={{ color: colors.coral, fontWeight: '600' }}>Create an account</Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing['3xl'] },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  logoWrap: { alignItems: 'center', marginBottom: spacing.xl, gap: 12 },
  brand: { fontFamily: fonts.brand, fontSize: 30, color: colors.text, letterSpacing: 4 },
  brandSub: { fontFamily: fonts.display, color: colors.textMuted, fontSize: 12, letterSpacing: 3, marginTop: 2 },
  h1: { ...type.h2, color: colors.text },
  sub: { ...type.body, color: colors.textMuted, marginTop: spacing.xs, marginBottom: spacing.lg },
  label: { ...type.overline, color: colors.textMuted, marginTop: spacing.lg, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.bgSoft,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: 16,
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  pwWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgSoft,
    borderRadius: radius.lg,
    paddingRight: 8,
  },
  pwInput: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: 16,
    fontSize: 16,
    fontWeight: '500',
    color: colors.text,
  },
  eye: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.bgMuted,
    borderRadius: 999,
  },
  eyeLabel: { fontSize: 12, fontWeight: '600', color: colors.text },
  cta: {
    backgroundColor: colors.coral,
    borderRadius: radius.full,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: spacing['2xl'],
    ...shadow.coral,
  },
  ctaText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  alt: { ...type.body, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl },
  forgotLink: { color: colors.coral, fontFamily: 'Montserrat_600SemiBold', fontSize: 14 },
  error: { ...type.body, color: colors.error, marginTop: spacing.md },
});
