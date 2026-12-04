import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ApiError, apiGet, apiPost } from '../src/api';
import { useAuth } from '../src/auth';
import { colors, spacing, type } from '../src/theme';

type Status = { verified: boolean; resend_after: number; delivery_status: string };

export default function VerifyEmail() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'verify' | 'resend' | null>(null);
  const lock = useRef(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('Enter the 6-digit code from your email. It expires in 30 minutes.');
  const [checking, setChecking] = useState(true);
  const verified = user?.email_verified === true;

  const loadStatus = useCallback(async () => {
    if (!user) return;
    try {
      const status = await apiGet<Status>('/auth/verification-status');
      setSeconds(status.resend_after);
      if (status.verified && !user.email_verified) await refresh();
      if (status.delivery_status === 'failed') setError('Your account is ready, but the email could not be sent. Please request another code.');
      if (status.delivery_status === 'rate_limited') setError('Email service is busy. Your account is saved. Request a code when the countdown ends.');
      if (status.delivery_status === 'not_sent') setMessage('Request a code below to verify your email.');
    } catch (e: any) { setError(e.message); }
    finally { setChecking(false); }
  }, [user, refresh]);
  useFocusEffect(useCallback(() => { loadStatus(); }, [loadStatus]));
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const continueToApp = () => {
    if (next === 'onboarding') router.replace('/onboarding');
    else if (next === 'home') router.replace('/(tabs)/home');
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/home');
  };

  const verify = async () => {
    if (lock.current) return;
    if (!/^[0-9]{6}$/.test(code)) { setError('Enter the full 6-digit code.'); return; }
    lock.current = true; setBusy('verify'); setError('');
    try {
      await apiPost('/auth/verify-email', { code });
      await refresh();
      setCode('');
    } catch (e: any) { setError(e.message); }
    finally { setBusy(null); lock.current = false; }
  };

  const resend = async () => {
    if (lock.current || seconds > 0) return;
    lock.current = true; setBusy('resend'); setError('');
    try {
      const result = await apiPost<{ already_verified?: boolean; resend_after?: number }>('/auth/resend-verification');
      if (result.already_verified) await refresh();
      else { setSeconds(result.resend_after ?? 60); setCode(''); setMessage('A new code has been sent. Use the latest email and check your spam folder.'); }
    } catch (e: any) {
      setError(e.message);
      if (e instanceof ApiError && e.retryAfter) setSeconds(e.retryAfter);
      else { const status = await apiGet<Status>('/auth/verification-status').catch(() => null); if (status) setSeconds(status.resend_after); }
    } finally { setBusy(null); lock.current = false; }
  };

  if (user === null) return <Redirect href="/login" />;
  if (!user) return <SafeAreaView style={styles.loading}><ActivityIndicator testID="verify-auth-loading" color={colors.coral} /></SafeAreaView>;
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable testID="verify-back" accessibilityLabel="Back" onPress={continueToApp} style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.text} /></Pressable>
          <View style={styles.icon}><Ionicons name={verified ? 'checkmark-circle-outline' : 'mail-outline'} size={40} color={verified ? colors.limeDark : colors.text} /></View>
          <Text testID="verify-title" style={styles.title}>{verified ? 'Email verified.' : 'Check your inbox.'}</Text>
          <Text testID="verify-email-address" style={styles.email}>{user.email}</Text>
          {verified ? (
            <>
              <Text testID="verify-success" style={styles.body}>You’re all set to book sessions, message coaches, and join the community.</Text>
              <Pressable testID="verify-continue" onPress={continueToApp} style={styles.primary}><Text style={styles.primaryText}>{next === 'onboarding' ? 'Set up trainer profile' : 'Continue'}</Text></Pressable>
            </>
          ) : (
            <>
              <Text testID="verify-instructions" style={styles.body}>{message}</Text>
              <Text style={styles.label}>VERIFICATION CODE</Text>
              <TextInput testID="verify-code-input" accessibilityLabel="6-digit verification code" value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000" placeholderTextColor={colors.textMuted} style={styles.code} keyboardType="number-pad" textContentType="oneTimeCode"
                autoComplete="one-time-code" maxLength={6} returnKeyType="done" onSubmitEditing={verify} editable={!busy} />
              {!!error && <Text testID="verify-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
              <Pressable testID="verify-submit" onPress={verify} disabled={!!busy || checking} style={({ pressed }) => [styles.primary, (!!busy || checking || pressed) && styles.dim]}>
                {busy === 'verify' ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>Verify email</Text>}
              </Pressable>
              <Pressable testID="verify-resend" onPress={resend} disabled={!!busy || checking || seconds > 0} style={[styles.secondary, (!!busy || checking || seconds > 0) && styles.dim]}>
                {busy === 'resend' ? <ActivityIndicator color={colors.text} /> : <Text testID="verify-resend-label" style={styles.secondaryText}>{seconds > 0 ? `Resend code in ${seconds}s` : 'Resend code'}</Text>}
              </Pressable>
              <Text testID="verify-help" style={styles.help}>No email yet? Check spam or junk. Resending replaces your previous code.</Text>
              <Pressable testID="verify-later" onPress={continueToApp} disabled={!!busy} style={styles.secondary}><Text style={styles.link}>I’ll verify later</Text></Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, loading: { flex: 1, justifyContent: 'center', backgroundColor: colors.bg },
  content: { flexGrow: 1, padding: spacing['2xl'], width: '100%', maxWidth: 520, alignSelf: 'center' },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSoft, marginBottom: spacing['3xl'] },
  icon: { width: 72, height: 72, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing['2xl'] },
  title: { ...type.h1, color: colors.text }, email: { ...type.h3, color: colors.text, marginTop: spacing.sm },
  body: { ...type.bodyLg, color: colors.textMuted, marginTop: spacing.lg }, label: { ...type.overline, color: colors.textMuted, marginTop: spacing['3xl'], marginBottom: spacing.sm },
  code: { minHeight: 64, backgroundColor: colors.bgSoft, borderWidth: 1, borderColor: colors.border, color: colors.text, fontFamily: 'Montserrat_600SemiBold', fontSize: 28, letterSpacing: 10, textAlign: 'center', paddingHorizontal: spacing.md },
  primary: { minHeight: 52, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, marginTop: spacing['2xl'] },
  primaryText: { ...type.h3, color: colors.white }, secondary: { minHeight: 48, padding: spacing.md, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm },
  secondaryText: { ...type.h3, color: colors.text }, link: { ...type.body, color: colors.textMuted, textDecorationLine: 'underline' },
  error: { ...type.body, color: colors.error, marginTop: spacing.lg }, help: { ...type.small, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg }, dim: { opacity: 0.55 },
});