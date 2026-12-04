import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { apiGet, apiPut } from '../src/api';
import { useAuth } from '../src/auth';
import { confirm, notify } from '../src/confirm';
import { AthlenEvent } from '../src/events';
import { LaunchPartyCard } from '../src/components/LaunchPartyCard';
import { colors, spacing, type } from '../src/theme';

export default function Events() {
  const router = useRouter();
  const { user } = useAuth();
  const [events, setEvents] = useState<AthlenEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setEvents(await apiGet<AthlenEvent[]>('/events')); setError(''); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const rsvp = async (event: AthlenEvent) => {
    if (!user) { router.push('/login'); return; }
    if (lock.current) return;
    lock.current = true;
    if (event.going && !await confirm('Cancel your RSVP?', 'You’ll be removed from the current guest list.', { confirmText: 'Cancel RSVP', destructive: true })) { lock.current = false; return; }
    setBusy(event.event_id);
    try {
      const updated = await apiPut<AthlenEvent>(`/events/${event.event_id}/rsvp`, { going: !event.going });
      setEvents((items) => items.map((item) => item.event_id === event.event_id ? updated : item));
    } catch (e: any) { notify('Could not update RSVP', e.message); }
    finally { lock.current = false; setBusy(null); }
  };
  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}><Pressable testID="events-back" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/home')} style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.text} /></Pressable><View><Text style={styles.kicker}>YES COACH!</Text><Text style={styles.title}>Meet the community</Text></View></View>
    {loading ? <ActivityIndicator testID="events-loading" color={colors.coral} style={styles.loading} /> : <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
      {!!error && <Pressable testID="events-retry" onPress={load} style={styles.retry}><Text testID="events-error" style={styles.error}>{error} · Retry</Text></Pressable>}
      {events.map((event) => <LaunchPartyCard key={event.event_id} event={event} busy={busy === event.event_id} onRsvp={() => rsvp(event)} />)}
      {!events.length && !error && <Text testID="events-empty" style={styles.empty}>New events will appear here.</Text>}
    </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.xl },
  back: { width: 44, height: 44, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center' }, kicker: { ...type.overline, color: colors.textMuted, letterSpacing: 0.8 }, title: { ...type.h2, color: colors.text, marginTop: 4 },
  content: { padding: spacing.lg, paddingBottom: spacing['4xl'], gap: spacing.xl, maxWidth: 660, width: '100%', alignSelf: 'center' }, loading: { marginTop: spacing['4xl'] },
  retry: { minHeight: 44, padding: spacing.md }, error: { ...type.body, color: colors.error }, empty: { ...type.body, color: colors.textMuted, textAlign: 'center' },
});