import { useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, TextInput, KeyboardAvoidingView, Platform,
  ScrollView, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appAlert as Alert } from '../src/confirm';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { apiPost } from '../src/api';
import { colors, radius, spacing, type, shadow } from '../src/theme';

export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [stage, setStage] = useState<'request' | 'verify'>('request');
  const [loading, setLoading] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);

  const requestReset = async () => {
    if (!email.trim()) return Alert.alert('Missing info', 'Enter your email.');
    setLoading(true);
    try {
      const r = await apiPost<{ sent: boolean; delivered_via: string; dev_code: string | null }>(
        '/auth/forgot-password',
        { email: email.trim() }
      );
      setDevCode(r.dev_code);
      setStage('verify');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally { setLoading(false); }
  };

  const submitReset = async () => {
    if (code.trim().length !== 6) return Alert.alert('Missing info', 'Enter the 6-digit code.');
    if (newPw.length < 6) return Alert.alert('Weak password', 'Password must be at least 6 characters.');
    setLoading(true);
    try {
      await apiPost('/auth/reset-password', { email: email.trim(), code: code.trim(), new_password: newPw });
      Alert.alert('Password reset', 'You can now log in with your new password.', [
        { text: 'Log in', onPress: () => router.replace('/login') },
      ]);
    } catch (e: any) {
      Alert.alert('Reset failed', e.message);
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={styles.container}>
            <Pressable onPress={() => router.back()} style={styles.backBtn} testID="forgot-back">
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>

            <Text style={styles.h1}>Forgot your password?</Text>
            <Text style={styles.sub}>
              {stage === 'request'
                ? "Enter your email — we'll send you a 6-digit code."
                : `Enter the code sent to ${email} and choose a new password.`}
            </Text>

            {stage === 'request' && (
              <>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  testID="forgot-email"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="yourname@gmail.com"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                />
                <Pressable
                  testID="forgot-send"
                  disabled={loading}
                  onPress={requestReset}
                  style={[styles.cta, loading && { opacity: 0.7 }]}
                >
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Send Reset Code</Text>}
                </Pressable>
              </>
            )}

            {stage === 'verify' && (
              <>
                {devCode && (
                  <View style={styles.devBanner} testID="forgot-dev-banner">
                    <Ionicons name="information-circle" size={18} color={colors.text} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.devTitle}>Email not configured yet</Text>
                      <Text style={styles.devBody}>
                        Your reset code:{' '}
                        <Text style={styles.devCode}>{devCode}</Text>
                      </Text>
                      <Text style={styles.devHint}>
                        (Once a SendGrid key is added, this will arrive by email instead.)
                      </Text>
                    </View>
                  </View>
                )}

                <Text style={styles.label}>6-digit Code</Text>
                <TextInput
                  testID="forgot-code"
                  value={code}
                  onChangeText={setCode}
                  placeholder="123456"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={[styles.input, { letterSpacing: 6, textAlign: 'center', fontSize: 22 }]}
                />

                <Text style={styles.label}>New Password (6+ chars)</Text>
                <View style={styles.pwWrap}>
                  <TextInput
                    testID="forgot-newpw"
                    value={newPw}
                    onChangeText={setNewPw}
                    placeholder="new password"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showPw}
                    style={styles.pwInput}
                  />
                  <Pressable testID="forgot-toggle-password" onPress={() => setShowPw((v) => !v)} hitSlop={20} style={styles.eye}>
                    <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.text} />
                    <Text style={styles.eyeLabel}>{showPw ? 'Hide' : 'Show'}</Text>
                  </Pressable>
                </View>

                <Pressable
                  testID="forgot-submit"
                  disabled={loading}
                  onPress={submitReset}
                  style={[styles.cta, loading && { opacity: 0.7 }]}
                >
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>Reset Password</Text>}
                </Pressable>

                <Pressable testID="forgot-resend" onPress={() => setStage('request')}>
                  <Text style={styles.altLink}>Wrong email? Start over</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing['3xl'] },
  backBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
  h1: { ...type.h1, color: colors.text },
  sub: { ...type.body, color: colors.textMuted, marginTop: spacing.xs, marginBottom: spacing.lg },
  label: { ...type.overline, color: colors.textMuted, marginTop: spacing.lg, marginBottom: spacing.xs },
  input: { backgroundColor: colors.bgSoft, borderRadius: radius.lg, paddingHorizontal: spacing.xl, paddingVertical: 16, fontSize: 16, color: colors.text },
  pwWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgSoft, borderRadius: radius.lg, paddingRight: 8 },
  pwInput: { flex: 1, paddingHorizontal: spacing.xl, paddingVertical: 16, fontSize: 16, color: colors.text },
  eye: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.bgMuted },
  eyeLabel: { fontSize: 12, fontFamily: 'Montserrat_600SemiBold', color: colors.text },
  cta: { backgroundColor: colors.coral, paddingVertical: 18, alignItems: 'center', marginTop: spacing['2xl'], ...shadow.coral },
  ctaText: { color: '#fff', fontFamily: 'Montserrat_700Bold', fontSize: 16 },
  altLink: { textAlign: 'center', color: colors.coral, fontFamily: 'Montserrat_600SemiBold', marginTop: spacing.xl },
  devBanner: { flexDirection: 'row', gap: 10, backgroundColor: '#F4FFC2', padding: 14, marginTop: 12, borderLeftWidth: 4, borderLeftColor: colors.limeDark },
  devTitle: { fontFamily: 'Montserrat_700Bold', color: colors.text, fontSize: 13 },
  devBody: { color: colors.text, marginTop: 4, fontSize: 13 },
  devCode: { fontFamily: 'Montserrat_700Bold', fontSize: 20, letterSpacing: 4, color: colors.limeDark },
  devHint: { color: colors.textMuted, fontSize: 11, marginTop: 4 },
});
