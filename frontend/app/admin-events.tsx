import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { apiGet } from '../src/api';
import { useAuth } from '../src/auth';
import { EventGuest, GuestPage, LAUNCH_EVENT_ID, pkr } from '../src/events';
import { EventAnnouncement } from '../src/components/EventAnnouncement';
import { colors, spacing, type } from '../src/theme';

function GuestRow({ guest }: { guest: EventGuest }) {
  return <View testID={`admin-attendee-${guest.user_id}`} style={styles.guest}>
    <View style={styles.guestTop}><Text testID={`admin-attendee-position-${guest.user_id}`} style={styles.position}>#{guest.position}</Text><View style={styles.guestIdentity}><Text testID={`admin-attendee-name-${guest.user_id}`} style={styles.name}>{guest.name}</Text><Text testID={`admin-attendee-role-${guest.user_id}`} style={styles.role}>{guest.role}</Text></View></View>
    <Text testID={`admin-attendee-email-${guest.user_id}`} selectable style={styles.email}>{guest.email}</Text>
    <View style={styles.guestBottom}><Text testID={`admin-attendee-date-${guest.user_id}`} style={styles.date}>{guest.rsvped_at ? new Date(guest.rsvped_at).toLocaleDateString() : 'Earlier RSVP · date not recorded'}</Text><Text testID={`admin-attendee-price-${guest.user_id}`} style={styles.price}>{pkr(guest.ticket_price_pkr)}</Text></View>
    <Text testID={`admin-attendee-discount-${guest.user_id}`} style={[styles.discount, !guest.discount_percent && styles.standard]}>{guest.discount_percent ? `EARLY RSVP · ${guest.discount_percent}% OFF` : 'STANDARD TICKET'}</Text>
  </View>;
}

export default function AdminEvents() {
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<GuestPage | null>(null);
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [busy, setBusy] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const load = useCallback(async (offset = 0, q = '') => {
    const id = ++requestId.current;
    if (offset) setMore(true); else setBusy(true);
    try {
      const page = await apiGet<GuestPage>(`/admin/events/${LAUNCH_EVENT_ID}/attendees?offset=${offset}&limit=50&q=${encodeURIComponent(q)}`);
      if (id !== requestId.current) return;
      setData((current) => offset && current ? { ...page, guests: [...current.guests, ...page.guests] } : page); setError('');
    } catch (e: any) { if (id === requestId.current) setError(e.message); }
    finally { if (id === requestId.current) { setBusy(false); setMore(false); } }
  }, []);
  useFocusEffect(useCallback(() => { if (user?.role === 'admin') load(0, appliedQuery); }, [load, appliedQuery, user?.role]));
  if (user === null) return <Redirect href="/login" />;
  if (user && user.role !== 'admin') return <Redirect href="/(tabs)/home" />;
  return <SafeAreaView style={styles.screen}><KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={styles.header}><Pressable testID="admin-events-back" accessibilityLabel="Back to admin" onPress={() => router.replace('/admin')} style={styles.back}><Ionicons name="arrow-back" size={22} color={colors.text} /></Pressable><View style={styles.guestIdentity}><Text style={styles.kicker}>LAUNCH PARTY</Text><Text style={styles.title}>Guest list</Text></View><Pressable testID="admin-events-refresh" accessibilityLabel="Refresh guests" onPress={() => load(0, appliedQuery)} style={styles.back}><Ionicons name="refresh-outline" size={20} color={colors.text} /></Pressable></View>
    <FlatList data={data?.guests ?? []} keyExtractor={(guest) => guest.user_id} renderItem={({ item }) => <GuestRow guest={item} />}
      keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={busy && !!data} onRefresh={() => load(0, appliedQuery)} />}
      ListHeaderComponent={<View style={styles.listHeader}>
        <View style={styles.stats}><View><Text testID="admin-total-rsvp-count" style={styles.big}>{data?.event.attendees_count ?? '—'}</Text><Text style={styles.statsLabel}>CONFIRMED RSVPS</Text></View><View style={styles.goal}><Text style={styles.goalText}>100</Text><Text style={styles.statsLabel}>GUEST GOAL</Text></View></View>
        <Text style={styles.helper}>PKR 5,000 per ticket. First 25 RSVPs: 25% off, PKR 3,750.</Text>
        <View style={styles.searchRow}><TextInput testID="admin-guests-search" accessibilityLabel="Search guests" value={query} onChangeText={setQuery} onSubmitEditing={() => setAppliedQuery(query.trim())} placeholder="Search name or email" placeholderTextColor={colors.textMuted} style={styles.search} /><Pressable testID="admin-guests-search-submit" onPress={() => { const q = query.trim(); setAppliedQuery(q); if (q === appliedQuery) load(0, q); }} style={styles.searchButton}><Ionicons name="search" size={22} color={colors.white} /></Pressable></View>
        {!!error && <Pressable testID="admin-guests-retry" onPress={() => load(0, appliedQuery)} style={styles.retry}><Text testID="admin-guests-error" style={styles.error}>{error} · Retry</Text></Pressable>}
        {busy && !data && <ActivityIndicator testID="admin-guests-loading" color={colors.coral} />}
      </View>}
      ListEmptyComponent={!busy && !error ? <Text testID="admin-guests-empty" style={styles.empty}>{appliedQuery ? 'No guests match your search.' : 'No RSVPs yet. Guests appear here as soon as they join.'}</Text> : null}
      ListFooterComponent={<View style={styles.listFooter}>
        {data && data.guests.length < data.total && <Pressable testID="admin-guests-load-more" disabled={more || busy} onPress={() => load(data.guests.length, appliedQuery)} style={styles.loadMore}>{more ? <ActivityIndicator color={colors.text} /> : <Text style={styles.name}>Load more guests</Text>}</Pressable>}
        {!!data && <EventAnnouncement event={data.event} onUpdated={(event) => setData((current) => current ? { ...current, event } : current)} />}
      </View>} />
  </KeyboardAvoidingView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.xl }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSoft },
  kicker: { ...type.overline, color: colors.textMuted, letterSpacing: 0.8 }, title: { ...type.h2, color: colors.text }, content: { padding: spacing.lg, paddingBottom: spacing['4xl'], gap: spacing.md, maxWidth: 760, width: '100%', alignSelf: 'center' },
  listHeader: { gap: spacing.lg, marginBottom: spacing.sm }, stats: { backgroundColor: colors.text, padding: spacing.xl, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, big: { ...type.h1, fontSize: 36, lineHeight: 42, color: colors.lime }, statsLabel: { ...type.overline, letterSpacing: 0.8, color: colors.white }, goal: { alignItems: 'flex-end' }, goalText: { ...type.h2, color: colors.white },
  helper: { ...type.body, color: colors.textMuted }, searchRow: { flexDirection: 'row', gap: spacing.sm }, search: { flex: 1, minHeight: 48, paddingHorizontal: spacing.md, backgroundColor: colors.bgSoft, ...type.body, color: colors.text }, searchButton: { width: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text },
  guest: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: spacing.sm }, guestTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md }, position: { ...type.h3, color: colors.textMuted, minWidth: 36 }, guestIdentity: { flex: 1 }, name: { ...type.h3, color: colors.text }, role: { ...type.small, color: colors.textMuted, textTransform: 'capitalize' }, email: { ...type.body, color: colors.text },
  guestBottom: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }, date: { ...type.small, color: colors.textMuted }, price: { ...type.h3, color: colors.text }, discount: { ...type.overline, letterSpacing: 0.6, color: colors.limeDark }, standard: { color: colors.textMuted },
  error: { ...type.body, color: colors.error }, retry: { minHeight: 44, padding: spacing.md }, empty: { ...type.body, color: colors.textMuted, textAlign: 'center', padding: spacing['2xl'] }, listFooter: { gap: spacing.xl, paddingTop: spacing.md }, loadMore: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
});