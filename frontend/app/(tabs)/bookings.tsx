import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, RefreshControl, Platform, Linking } from 'react-native';
import { appAlert as Alert } from '../../src/confirm';
import { VerificationBanner } from '../../src/components/VerificationBanner';
import { TrainingVenueCard } from '../../src/components/TrainingVenueCard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiGet, apiPatch, apiPost, Booking } from '../../src/api';
import { useAuth } from '../../src/auth';
import { colors, shadow, spacing, type } from '../../src/theme';

type BK = Booking & { paid?: boolean };

const STATUS_COLORS: Record<string, string> = {
  pending: colors.warning,
  accepted: colors.blue,
  paid: colors.limeDark,
  completed: colors.text,
  rejected: colors.error,
  cancelled: colors.textMuted,
  no_show_client: colors.error,
  no_show_trainer: colors.error,
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'UNCONFIRMED · AWAITING TRAINER',
  accepted: 'UNCONFIRMED · PAY TO CONFIRM',
  paid: 'CONFIRMED',
  completed: 'COMPLETED',
  rejected: 'DECLINED',
  cancelled: 'CANCELLED',
  no_show_client: 'CLIENT NO-SHOW',
  no_show_trainer: 'TRAINER NO-SHOW',
};

function useCountdown(target: string) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const diff = new Date(target).getTime() - now;
  return {
    diff,
    label:
      diff <= 0
        ? 'Session time reached'
        : (() => {
            const h = Math.floor(diff / 3600000);
            const m = Math.floor((diff % 3600000) / 60000);
            if (h > 0) return `Starts in ${h}h ${m}m`;
            return `Starts in ${m}m`;
          })(),
    urgent: diff > 0 && diff <= 30 * 60 * 1000,
    critical: diff > 0 && diff <= 5 * 60 * 1000,
  };
}

function notify(title: string, body: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') new Notification(title, { body });
    else if (Notification.permission !== 'denied') Notification.requestPermission();
  }
}

function BookingCard({ item, isClient, onAction }: { item: BK; isClient: boolean; onAction: (id: string, status: string) => void }) {
  const router = useRouter();
  const otherName = isClient ? item.trainer_name : item.client_name;
  const isFuture = new Date(item.scheduled_at).getTime() > Date.now();
  const showCountdown = item.status === 'paid' && isFuture;
  const cd = useCountdown(item.scheduled_at);
  const [paying, setPaying] = useState(false);
  const payLock = useRef(false);

  useEffect(() => {
    if (!showCountdown) return;
    if (cd.critical) notify('Athlen · 5 min to go', `Session with ${otherName} starts in 5 minutes.`);
    else if (cd.urgent) notify('Athlen · 30 min reminder', `Session with ${otherName} starts in 30 minutes.`);
  }, [cd.critical, cd.urgent, otherName, showCountdown]);

  const pay = async () => {
    if (payLock.current) return;
    payLock.current = true; setPaying(true);
    try {
      await apiPost(`/bookings/${item.booking_id}/pay`);
      onAction(item.booking_id, 'paid');
    } catch (e: any) { Alert.alert('Payment failed', e.message); }
    finally { payLock.current = false; setPaying(false); }
  };

  return (
    <View style={styles.card} testID={`booking-${item.booking_id}`}>
      <View style={styles.cardTop}>
        <View style={{ flex: 1 }}>
          <Text testID={`booking-name-${item.booking_id}`} style={styles.name}>{otherName}</Text>
          <Text style={styles.meta}>
            {item.session_type === 'online' ? 'Online' : 'In-person'} · Rs. {item.rate.toLocaleString()}
          </Text>
          <Text style={styles.time}>{new Date(item.scheduled_at).toLocaleString()}</Text>
        </View>
        <View style={[styles.pill, { backgroundColor: STATUS_COLORS[item.status] + '22' }]}>
          <Text style={[styles.pillText, { color: STATUS_COLORS[item.status] }]}>
            {STATUS_LABEL[item.status] || item.status.toUpperCase()}
          </Text>
        </View>
      </View>

      {item.session_type === 'in_person' && item.training_venue && <TrainingVenueCard name={item.training_venue.name} address={item.training_venue.address} city={item.training_venue.city} scope={`saved-booking-${item.booking_id}`} />}
      {showCountdown && (
        <View style={[styles.countdown, cd.critical && { backgroundColor: '#FFE1E1', borderLeftColor: colors.error }, cd.urgent && !cd.critical && { backgroundColor: '#FFF4C2', borderLeftColor: colors.warning }]}>
          <Ionicons name="time" size={16} color={cd.critical ? colors.error : cd.urgent ? colors.warning : colors.limeDark} />
          <Text style={styles.countdownText}>{cd.label}</Text>
        </View>
      )}

      {/* Join video call for online + paid bookings within window */}
      {item.status === 'paid' && item.session_type === 'online' && cd.diff <= 15 * 60 * 1000 && cd.diff >= -90 * 60 * 1000 && (
        <Pressable
          testID={`booking-join-${item.booking_id}`}
          onPress={() => {
            const url = `https://meet.jit.si/AthlenBooking_${item.booking_id}`;
            Linking.openURL(url).catch(() => Alert.alert('Video call', 'Could not open call link.'));
          }}
          style={styles.joinCall}
        >
          <Ionicons name="videocam" size={18} color="#fff" />
          <Text style={styles.joinCallText}>Join Video Call</Text>
        </Pressable>
      )}

      {item.notes ? <Text style={styles.notes}>&ldquo;{item.notes}&rdquo;</Text> : null}

      <View style={styles.actions}>
        <Pressable testID={`booking-message-${item.booking_id}`} onPress={() => router.push(`/chat/${isClient ? item.trainer_id : item.client_id}`)} style={styles.secBtn}>
          <Ionicons name="chatbubble-outline" size={16} color={colors.text} />
          <Text style={styles.secBtnText}>Message</Text>
        </Pressable>

        {/* Client actions */}
        {isClient && item.status === 'accepted' && (
          <Pressable testID={`booking-pay-${item.booking_id}`} disabled={paying} onPress={pay} style={[styles.secBtn, { backgroundColor: colors.coral, opacity: paying ? 0.5 : 1 }]}>
            <Ionicons name="card" size={16} color="#fff" />
            <Text style={[styles.secBtnText, { color: '#fff' }]}>Pay Rs. {item.rate.toLocaleString()}</Text>
          </Pressable>
        )}
        {isClient && item.status === 'pending' && (
          <Pressable testID={`booking-cancel-${item.booking_id}`} onPress={() => onAction(item.booking_id, 'cancelled')} style={[styles.secBtn, { backgroundColor: '#FFE1E1' }]}>
            <Text style={[styles.secBtnText, { color: colors.error }]}>Cancel</Text>
          </Pressable>
        )}
        {isClient && item.status === 'paid' && !isFuture && (
          <Pressable testID={`booking-noshow-trainer-${item.booking_id}`} onPress={() => onAction(item.booking_id, 'no_show_trainer')} style={[styles.secBtn, { backgroundColor: '#FFE1E1' }]}>
            <Text style={[styles.secBtnText, { color: colors.error }]}>Trainer didn&apos;t show</Text>
          </Pressable>
        )}
        {isClient && item.status === 'completed' && (
          <Pressable testID={`booking-review-${item.booking_id}`} onPress={() => router.push(`/review?booking=${item.booking_id}&trainer=${item.trainer_id}`)} style={[styles.secBtn, { backgroundColor: colors.purple }]}>
            <Text style={[styles.secBtnText, { color: '#fff' }]}>Leave Review</Text>
          </Pressable>
        )}

        {/* Trainer actions */}
        {!isClient && item.status === 'pending' && (
          <>
            <Pressable testID={`booking-accept-${item.booking_id}`} onPress={() => onAction(item.booking_id, 'accepted')} style={[styles.secBtn, { backgroundColor: colors.lime }]}>
              <Text style={styles.secBtnText}>Approve</Text>
            </Pressable>
            <Pressable testID={`booking-reject-${item.booking_id}`} onPress={() => onAction(item.booking_id, 'rejected')} style={[styles.secBtn, { backgroundColor: '#FFE1E1' }]}>
              <Text style={[styles.secBtnText, { color: colors.error }]}>Decline</Text>
            </Pressable>
          </>
        )}
        {!isClient && item.status === 'accepted' && (
          <View style={[styles.secBtn, { backgroundColor: colors.bgSoft }]}>
            <Ionicons name="hourglass-outline" size={14} color={colors.textMuted} />
            <Text style={[styles.secBtnText, { color: colors.textMuted }]}>Waiting for payment</Text>
          </View>
        )}
        {!isClient && item.status === 'paid' && (
          <>
            <Pressable testID={`booking-complete-${item.booking_id}`} onPress={() => onAction(item.booking_id, 'completed')} style={[styles.secBtn, { backgroundColor: colors.text }]}>
              <Text style={[styles.secBtnText, { color: '#fff' }]}>Mark Completed</Text>
            </Pressable>
            <Pressable testID={`booking-noshow-client-${item.booking_id}`} onPress={() => onAction(item.booking_id, 'no_show_client')} style={[styles.secBtn, { backgroundColor: '#FFE1E1' }]}>
              <Text style={[styles.secBtnText, { color: colors.error }]}>Client no-show</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

export default function Bookings() {
  const { user } = useAuth();
  const [list, setList] = useState<BK[]>([]);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const actionLocks = useRef(new Set<string>());

  const load = useCallback(async () => {
    try {
      const r = await apiGet<BK[]>('/bookings');
      setList(r);
      setError('');
    } catch (e: any) { setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const filtered = list.filter((b) =>
    tab === 'upcoming'
      ? ['pending', 'accepted', 'paid'].includes(b.status)
      : ['completed', 'rejected', 'cancelled', 'no_show_client', 'no_show_trainer'].includes(b.status)
  );

  const updateStatus = async (id: string, status: string) => {
    if (actionLocks.current.has(id)) return;
    actionLocks.current.add(id);
    try {
      if (status === 'paid') { await load(); return; }
      await apiPatch(`/bookings/${id}`, { status });
      await load();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { actionLocks.current.delete(id); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>My Bookings</Text>
        <View style={styles.tabs}>
          <Pressable testID="bookings-tab-upcoming" onPress={() => setTab('upcoming')} style={[styles.tab, tab === 'upcoming' && styles.tabActive]}>
            <Text style={[styles.tabText, tab === 'upcoming' && { color: '#fff' }]}>Upcoming</Text>
          </Pressable>
          <Pressable testID="bookings-tab-past" onPress={() => setTab('past')} style={[styles.tab, tab === 'past' && styles.tabActive]}>
            <Text style={[styles.tabText, tab === 'past' && { color: '#fff' }]}>Past</Text>
          </Pressable>
        </View>
      </View>

      <VerificationBanner scope="bookings" />
      {!!error && <Pressable testID="bookings-retry" onPress={load} style={{ padding: spacing.md, minHeight: 44 }}><Text testID="bookings-error" style={{ color: colors.error }}>{error} · Tap to retry</Text></Pressable>}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.coral} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(b) => b.booking_id}
          contentContainerStyle={{ padding: spacing['2xl'], gap: 12, paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          renderItem={({ item }) => (
            <BookingCard item={item} isClient={user?.role === 'client'} onAction={updateStatus} />
          )}
          ListEmptyComponent={
            <Text style={{ textAlign: 'center', color: colors.textMuted, padding: 40 }}>
              No bookings yet.
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing['2xl'] },
  title: { ...type.h2, color: colors.text, marginBottom: spacing.lg },
  tabs: { flexDirection: 'row', backgroundColor: colors.bgSoft, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  tabActive: { backgroundColor: colors.text },
  tabText: { fontFamily: 'Montserrat_600SemiBold', color: colors.text },
  card: { backgroundColor: '#fff', padding: spacing.lg, borderWidth: 1, borderColor: colors.border, ...shadow.soft, gap: 8 },
  cardTop: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.md },
  name: { ...type.h3, color: colors.text },
  meta: { ...type.small, color: colors.textMuted, marginTop: 2 },
  time: { fontSize: 13, color: colors.text, marginTop: 4, fontFamily: 'Montserrat_600SemiBold' },
  pill: { paddingHorizontal: 8, paddingVertical: 6, alignSelf: 'flex-start', maxWidth: '100%' },
  pillText: { fontSize: 10, fontFamily: 'Montserrat_700Bold', letterSpacing: 1 },
  countdown: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#F4FFC2', padding: 10, borderLeftWidth: 4, borderLeftColor: colors.limeDark, marginTop: 2 },
  countdownText: { ...type.body, color: colors.text, fontFamily: 'Montserrat_600SemiBold' },
  joinCall: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.purple, paddingVertical: 12, marginTop: 2 },
  joinCallText: { color: '#fff', fontFamily: 'Montserrat_700Bold', fontSize: 14 },
  notes: { fontStyle: 'italic', color: colors.textMuted, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  secBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.bgSoft },
  secBtnText: { fontFamily: 'Montserrat_600SemiBold', color: colors.text, fontSize: 13 },
});
