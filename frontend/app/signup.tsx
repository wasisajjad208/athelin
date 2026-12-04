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
import { useAuth } from '../src/auth';
import { colors, radius, spacing, type, shadow } from '../src/theme';

type Role = 'client' | 'trainer';

export default function Signup() {
  const router = useRouter();
  const { signUp } = useAuth();
  const [role, setRole] = useState<Role>('client');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showError = (title: string, msg: string) => {
    setError(msg);
  };

  const submit = async () => {
    setError(null);
    if (!name.trim() || !email.trim() || password.length < 6) {
      showError('Missing info', 'Enter name, email, and at least 6-char password.');
      return;
    }
    setLoading(true);
    try {
      const account = await signUp(email.trim(), password, name.trim(), role);
      if (account.rules_acceptance_required) router.replace('/rules');
      else router.replace({ pathname: '/verify-email', params: { next: role === 'trainer' ? 'onboarding' : 'home' } });
    } catch (e: any) {
      showError('Signup failed', e.message);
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
            <Pressable onPress={() => router.back()} style={styles.backBtn} testID="signup-back">
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.h1}>Join Athlen.</Text>
            <Text style={styles.sub}>Who are you?</Text>

            <View style={styles.rolePicker} testID="role-picker">
              <Pressable
                testID="role-client"
                onPress={() => setRole('client')}
                style={[styles.roleCard, role === 'client' && { borderColor: colors.coral, backgroundColor: '#FFF0F4' }]}
              >
                <View style={[styles.roleIcon, { backgroundColor: role === 'client' ? colors.coral : colors.bgSoft }]}>
                  <Ionicons name="barbell-outline" size={24} color={role === 'client' ? '#fff' : colors.text} />
                </View>
                <Text style={styles.roleTitle}>Client</Text>
                <Text style={styles.roleSub}>Find trainers, book sessions</Text>
              </Pressable>
              <Pressable
                testID="role-trainer"
                onPress={() => setRole('trainer')}
                style={[styles.roleCard, role === 'trainer' && { borderColor: colors.blue, backgroundColor: '#E8FBFF' }]}
              >
                <View style={[styles.roleIcon, { backgroundColor: role === 'trainer' ? colors.blue : colors.bgSoft }]}>
                  <Ionicons name="medal-outline" size={24} color={role === 'trainer' ? '#fff' : colors.text} />
                </View>
                <Text style={styles.roleTitle}>Trainer</Text>
                <Text style={styles.roleSub}>Get clients, grow your brand</Text>
              </Pressable>
            </View>

            <Text style={styles.label}>Full Name</Text>
            <TextInput
              testID="signup-name"
              value={name}
              onChangeText={setName}
              placeholder="Ali Raza"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
            <Text style={styles.label}>Email</Text>
            <TextInput
              testID="signup-email"
              value={email}
              onChangeText={setEmail}
              placeholder="yourname@gmail.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
            <Text testID="signup-email-help" style={{ color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 6 }}>Use any working email you can access. We’ll send your verification code there.</Text>
            <Text style={styles.label}>Password (6+ chars)</Text>
            <View style={styles.pwWrap}>
              <TextInput
                testID="signup-password"
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPw}
                style={styles.pwInput}
              />
              <Pressable
                testID="signup-toggle-pw"
                onPress={() => setShowPw((v) => !v)}
                hitSlop={12}
                style={styles.eye}
              >
                <Ionicons
                  name={showPw ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>
            <Pressable
              testID="signup-submit"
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
                <Text style={styles.ctaText}>Create Account</Text>
              )}
            </Pressable>
            {error && (
              <View testID="signup-error" style={{ backgroundColor: '#FFE5E5', borderWidth: 1, borderColor: colors.error, padding: 12 }}>
                <Text style={{ color: colors.error, fontFamily: 'Montserrat_600SemiBold', fontSize: 13 }}>{error}</Text>
              </View>
            )}
            <Pressable onPress={() => router.replace('/login')} testID="signup-goto-login">
              <Text style={styles.alt}>
                Already registered?{' '}
                <Text style={{ color: colors.coral, fontWeight: '600' }}>Log in</Text>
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
  h1: { ...type.h1, color: colors.text },
  sub: { ...type.bodyLg, color: colors.textMuted, marginTop: spacing.xs, marginBottom: spacing.xl },
  rolePicker: { flexDirection: 'row', gap: 12 },
  roleCard: {
    flex: 1,
    backgroundColor: colors.bgSoft,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: 8,
  },
  roleIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  roleTitle: { fontSize: 18, fontWeight: '600', color: colors.text },
  roleSub: { fontSize: 12, color: colors.textMuted, fontWeight: '500' },
  label: { ...type.overline, color: colors.textMuted, marginTop: spacing.xl, marginBottom: spacing.xs },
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
});
