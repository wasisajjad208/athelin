import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { ApiError, apiGet, apiPost, User } from '../src/api';
import { useAuth } from '../src/auth';
import { RulesDocument } from '../src/rules';
import { colors, spacing, type } from '../src/theme';

export default function Rules() {
  const router = useRouter();
  const { user, refresh, signOut } = useAuth();
  const [document, setDocument] = useState<RulesDocument | null>(null);
  const [error, setError] = useState('');
  const [read, setRead] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const sizes = useRef({ viewport: 0, content: 0, offset: 0 });
  const accepted = !!user && !!document && user.accepted_rules_version === document.version;
  const required = !!user && !accepted;

  const load = useCallback(async () => {
    try { setError(''); setDocument(await apiGet<RulesDocument>('/rules/current')); }
    catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const checkEnd = () => {
    const { viewport, content, offset } = sizes.current;
    if (content > 0 && viewport > 0 && offset + viewport >= content - 32) setRead(true);
  };

  const accept = async () => {
    if (!document || !read || !checked || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const account = await apiPost<User>('/rules/accept', { version: document.version, accepted: true });
      await refresh();
      if (account.role === 'admin') router.replace('/admin');
      else if (!account.email_verified) router.replace({ pathname: '/verify-email', params: { next: account.role === 'trainer' && !account.trainer_profile_complete ? 'onboarding' : 'home' } });
      else if (account.role === 'trainer' && !account.trainer_profile_complete) router.replace('/onboarding');
      else router.replace('/(tabs)/home');
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 409) {
        await load(); setRead(false); setChecked(false); scroll.current?.scrollTo({ y: 0, animated: true });
      }
      setError(e.message);
    } finally { setBusy(false); lock.current = false; }
  };

  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}>
      {!required && <Pressable testID="rules-back" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')} style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.text} /></Pressable>}
      <View style={styles.heading}><Text testID="rules-brand" style={styles.kicker}>ATHLEN / OUR COMMUNITY</Text><Text testID="rules-title" style={styles.title}>Rules & code of conduct</Text></View>
    </View>
    {!document ? <View style={styles.loading}>{error ? <Pressable testID="rules-retry" onPress={load} style={styles.retry}><Text testID="rules-load-error" style={styles.error}>{error} · Retry</Text></Pressable> : <ActivityIndicator testID="rules-loading" color={colors.coral} />}</View> :
      <ScrollView testID="rules-scroll" ref={scroll} contentContainerStyle={styles.content} scrollEventThrottle={16}
        onLayout={(event) => { sizes.current.viewport = event.nativeEvent.layout.height; checkEnd(); }}
        onContentSizeChange={(_, height) => { sizes.current.content = height; checkEnd(); }}
        onScroll={(event) => { sizes.current.offset = event.nativeEvent.contentOffset.y; checkEnd(); }}>
        <View style={styles.introCard}>
          <Ionicons name="shield-checkmark-outline" size={28} color={colors.text} />
          <Text testID="rules-intro" style={styles.intro}>{required ? 'A good community starts with a shared understanding. Please read these rules and accept them to continue.' : 'Our shared commitment to safe, respectful training.'}</Text>
          <Text testID="rules-version" style={styles.meta}>Updated {document.updated_at} · Version {document.version}</Text>
        </View>
        {document.sections.map((section, index) => <View key={section.title} testID={`rules-section-${index}`} style={styles.section}>
          <View style={styles.sectionHeading}><Text testID={`rules-section-number-${index}`} style={styles.number}>{String(index + 1).padStart(2, '0')}</Text><Text testID={`rules-section-title-${index}`} style={styles.sectionTitle}>{section.title}</Text></View>
          {section.items.map((item, i) => <View key={i} style={styles.row}><View style={styles.dot} /><Text testID={`rules-item-${index}-${i}`} style={styles.body}>{item}</Text></View>)}
        </View>)}
        <View testID="rules-acceptance-section" style={styles.acceptance}>
          {accepted ? <View testID="rules-accepted-badge" style={styles.receipt}>
            <Ionicons name="checkmark-circle" color={colors.limeDark} size={24} />
            <View style={styles.heading}><Text style={styles.sectionTitle}>Rules accepted</Text><Text testID="rules-accepted-date" style={styles.meta}>{user?.rules_accepted_at ? new Date(user.rules_accepted_at).toLocaleString() : 'Acceptance saved'} · Version {document.version}</Text></View>
          </View> : user ? <>
            <Pressable testID="rules-accept-checkbox" accessibilityRole="checkbox" accessibilityState={{ checked, disabled: !read || busy }} disabled={!read || busy} onPress={() => setChecked((v) => !v)} style={styles.checkboxRow}>
              <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={26} color={read ? colors.text : colors.textMuted} />
              <Text testID="rules-accept-label" style={styles.checkboxText}>I have read and agree to these rules.</Text>
            </Pressable>
            {!read && <Text testID="rules-read-hint" style={styles.meta}>Read to the bottom to enable acceptance.</Text>}
            {!!error && <Text testID="rules-accept-error" accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Pressable testID="accept-rules-button" accessibilityRole="button" disabled={!checked || !read || busy} onPress={accept} style={({ pressed }) => [styles.cta, (!checked || !read || busy || pressed) && styles.dim]}>
              {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.ctaText}>Accept & continue</Text>}
            </Pressable>
            <Text style={styles.meta}>We’ll only ask again if these rules change.</Text>
          </> : <Pressable testID="rules-sign-in" style={styles.cta} onPress={() => router.push('/login')}><Text style={styles.ctaText}>Sign in to accept</Text></Pressable>}
        </View>
        {required && <Pressable testID="rules-sign-out" disabled={busy} onPress={async () => { await signOut(); router.replace('/welcome'); }} style={styles.signOut}><Text style={styles.meta}>Not ready to accept? Log out</Text></Pressable>}
      </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.xl, borderBottomWidth: 1, borderBottomColor: colors.border },
  heading: { flex: 1 }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSoft }, kicker: { ...type.overline, color: colors.textMuted, letterSpacing: 0.8 }, title: { ...type.h2, color: colors.text, marginTop: spacing.xs },
  content: { padding: spacing['2xl'], gap: spacing['3xl'], paddingBottom: spacing['4xl'], maxWidth: 760, width: '100%', alignSelf: 'center' }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  introCard: { backgroundColor: colors.bgSoft, padding: spacing.xl, gap: spacing.md }, intro: { ...type.bodyLg, color: colors.text }, meta: { ...type.small, color: colors.textMuted },
  section: { gap: spacing.md }, sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md }, number: { ...type.overline, color: colors.coral }, sectionTitle: { ...type.h3, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }, dot: { width: 4, height: 4, backgroundColor: colors.textMuted, marginTop: 8 }, body: { flex: 1, ...type.body, color: colors.text },
  acceptance: { paddingTop: spacing.xl, borderTopWidth: 1, borderColor: colors.border, gap: spacing.md }, receipt: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', backgroundColor: colors.bgSoft, padding: spacing.lg },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 }, checkboxText: { ...type.bodyLg, color: colors.text, flex: 1 },
  cta: { backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: spacing.md }, ctaText: { ...type.h3, color: colors.white }, dim: { opacity: 0.45 },
  error: { ...type.body, color: colors.error }, retry: { padding: spacing.xl, minHeight: 44 }, signOut: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});