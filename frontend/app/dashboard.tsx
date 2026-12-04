import { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { appAlert as Alert } from '../src/confirm';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { apiGet, apiPatch, Booking } from '../src/api';
import { useAuth } from '../src/auth';
import { colors, radius, shadow, spacing, type } from '../src/theme';

type Stats = {
  pending_requests: number;
  active_clients: number;
  completed_sessions: number;
  total_earnings_pkr: number;
};

export default function Dashboard() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [pending, setPending] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, bks] = await Promise.all([
        apiGet<Stats>('/trainer/stats'),
        apiGet<Booking[]>('/bookings'),
      ]);
      setStats(s);
      setPending(bks.filter((b) => b.status === 'pending'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (id: string, status: string) => {
    try {
      await apiPatch(`/bookings/${id}`, { status });
      load();
    } catch (e: any) { Alert.alert('Error', e.message); }
  };

  const logout = async () => { await signOut(); router.replace('/welcome'); };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.kicker}>ATHLEN DASHBOARD</Text>
            <Text style={styles.title}>Hi, {user?.name?.split(' ')[0]}.</Text>
          </View>
          <View style={{ gap: 8, alignItems: 'flex-end' }}>
            <Pressable
              testID="dashboard-view-feed"
              onPress={() => router.push('/(tabs)/home')}
              style={styles.viewFeedBtn}
            >
              <Ionicons name="flash" size={16} color={colors.text} />
              <Text style={styles.viewFeedText}>View Feed</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/onboarding')} style={styles.iconBtn} testID="dashboard-edit">
              <Ionicons name="settings-outline" size={20} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {loading || !stats ? (
          <ActivityIndicator color={colors.coral} style={{ marginTop: 40 }} />
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { backgroundColor: '#FFE8EE' }]}>
                <Ionicons name="time" size={16} color={colors.coral} />
                <Text style={styles.statNum} numberOfLines={1} adjustsFontSizeToFit>{stats.pending_requests}</Text>
                <Text style={styles.statLabel}>PENDING</Text>
              </View>
              <View style={[styles.statCard, { backgroundColor: '#E8FBFF' }]}>
                <Ionicons name="people" size={16} color={colors.blue} />
                <Text style={styles.statNum} numberOfLines={1} adjustsFontSizeToFit>{stats.active_clients}</Text>
                <Text style={styles.statLabel}>ACTIVE</Text>
              </View>
              <View style={[styles.statCard, { backgroundColor: '#F4FFC2' }]}>
                <Ionicons name="trending-up" size={16} color={colors.limeDark} />
                <Text style={styles.earnNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                  Rs.{stats.total_earnings_pkr.toLocaleString()}
                </Text>
                <Text style={styles.statLabel}>EARNED</Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Incoming Requests</Text>
              {pending.length === 0 ? (
                <Text style={{ color: colors.textMuted, marginTop: 12 }}>No pending requests right now.</Text>
              ) : (
                pending.map((b) => (
                  <View key={b.booking_id} style={styles.reqCard} testID={`dashboard-req-${b.booking_id}`}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reqName}>{b.client_name}</Text>
                      <Text style={styles.reqMeta}>
                        {b.session_type === 'online' ? 'Online' : 'In-person'} · Rs. {b.rate.toLocaleString()}
                      </Text>
                      <Text style={styles.reqTime}>{new Date(b.scheduled_at).toLocaleString()}</Text>
                      {b.notes ? <Text style={styles.reqNotes}>&ldquo;{b.notes}&rdquo;</Text> : null}
                    </View>
                    <View style={{ gap: 8 }}>
                      <Pressable
                        testID={`dashboard-accept-${b.booking_id}`}
                        onPress={() => act(b.booking_id, 'accepted')}
                        style={[styles.qBtn, { backgroundColor: colors.lime }]}
                      >
                        <Text style={styles.qBtnText}>Accept</Text>
                      </Pressable>
                      <Pressable
                        testID={`dashboard-reject-${b.booking_id}`}
                        onPress={() => act(b.booking_id, 'rejected')}
                        style={[styles.qBtn, { backgroundColor: '#FFE1E1' }]}
                      >
                        <Text style={[styles.qBtnText, { color: colors.error }]}>Decline</Text>
                      </Pressable>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.section}>
              <Pressable onPress={() => router.push('/(tabs)/bookings')} style={styles.linkCard} testID="dashboard-all-bookings">
                <Ionicons name="calendar" size={20} color={colors.text} />
                <Text style={styles.linkText}>All Bookings</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
              <Pressable onPress={() => router.push('/(tabs)/messages')} style={styles.linkCard} testID="dashboard-messages">
                <Ionicons name="chatbubbles" size={20} color={colors.text} />
                <Text style={styles.linkText}>Messages</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
              <Pressable onPress={() => router.push('/onboarding')} style={styles.linkCard} testID="dashboard-edit-venue">
                <Ionicons name="location-outline" size={20} color={colors.text} />
                <Text style={styles.linkText}>Edit venue & availability</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
              <Pressable onPress={logout} style={[styles.linkCard, { backgroundColor: '#FFE5E5' }]} testID="dashboard-logout">
                <Ionicons name="log-out-outline" size={20} color={colors.error} />
                <Text style={[styles.linkText, { color: colors.error }]}>Log out</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: spacing['2xl'] },
  kicker: { ...type.overline, color: colors.textMuted },
  title: { ...type.h1, color: colors.text, marginTop: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center' },
  viewFeedBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.lime, paddingHorizontal: 14, paddingVertical: 10 },
  viewFeedText: { color: colors.text, fontFamily: 'Montserrat_600SemiBold', fontSize: 13 },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing['2xl'] },
  statCard: { flex: 1, padding: 12, borderRadius: 0, gap: 2, minWidth: 0, borderWidth: 1, borderColor: colors.border },
  statNum: { fontWeight: '600', fontSize: 20, color: colors.text, marginTop: 4 },
  earnNum: { fontWeight: '600', fontSize: 13, color: colors.text, marginTop: 4 },
  statLabel: { fontSize: 9, fontWeight: '600', color: colors.textMuted, letterSpacing: 1 },
  section: { padding: spacing['2xl'], gap: 10 },
  sectionTitle: { ...type.h3, color: colors.text, marginBottom: 6 },
  reqCard: {
    backgroundColor: '#fff', borderRadius: radius.xl, padding: spacing.lg,
    flexDirection: 'row', gap: 12, borderWidth: 1, borderColor: colors.border, ...shadow.soft,
  },
  reqName: { fontWeight: '600', fontSize: 16, color: colors.text },
  reqMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2, fontWeight: '600' },
  reqTime: { color: colors.text, fontSize: 13, marginTop: 4, fontWeight: '600' },
  reqNotes: { color: colors.textMuted, fontStyle: 'italic', marginTop: 6, fontSize: 13 },
  qBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, minWidth: 86, alignItems: 'center' },
  qBtnText: { fontWeight: '600', color: colors.text, fontSize: 13 },
  linkCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', padding: spacing.lg, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border,
  },
  linkText: { flex: 1, fontWeight: '500', color: colors.text, fontSize: 15 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
});
