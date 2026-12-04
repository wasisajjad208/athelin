import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { appAlert as Alert } from '../src/confirm';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiGet } from '../src/api';
import { useAuth } from '../src/auth';
import { colors, shadow, spacing, type } from '../src/theme';
import { AthlenEvent, LAUNCH_EVENT_ID } from '../src/events';

type Stats = {
  totals: { trainers: number; clients: number; admins: number; bookings: number; revenue_pkr: number };
  bookings_by_status: { pending: number; accepted: number; completed: number; rejected: number; cancelled: number };
  trainers: { booked: number; idle: number };
  clients: { active: number; idle: number };
};

export default function AdminDashboard() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [idleTrainers, setIdleTrainers] = useState<any[]>([]);
  const [recent, setRecent] = useState<any[]>([]);
  const [pendingPay, setPendingPay] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [launch, setLaunch] = useState<AthlenEvent | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, idle, r, pp, events] = await Promise.all([
        apiGet<Stats>('/admin/stats'),
        apiGet<any[]>('/admin/idle-trainers'),
        apiGet<any[]>('/admin/recent-bookings').catch(() => []),
        apiGet<any[]>('/admin/pending-payments').catch(() => []),
        apiGet<AthlenEvent[]>('/admin/events'),
      ]);
      setStats(s);
      setIdleTrainers(idle);
      setRecent(r);
      setPendingPay(pp);
      setLaunch(events.find((event) => event.event_id === LAUNCH_EVENT_ID) ?? null);
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const logout = async () => {
    await signOut();
    router.replace('/welcome');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.kicker}>ADMIN CONTROL</Text>
            <Text style={styles.title}>Athlen Overview</Text>
            <Text style={styles.name}>{user?.name}</Text>
          </View>
          <View style={{ gap: 8, alignItems: 'flex-end' }}>
            <Pressable
              testID="admin-view-app"
              onPress={() => router.push('/(tabs)/home')}
              style={styles.viewAppBtn}
            >
              <Ionicons name="grid-outline" size={16} color={colors.text} />
              <Text style={styles.viewAppText}>View Feed</Text>
            </Pressable>
            <Pressable testID="admin-logout" onPress={logout} style={styles.logoutBtn}>
              <Ionicons name="log-out-outline" size={16} color={colors.error} />
              <Text style={styles.logoutText}>Log out</Text>
            </Pressable>
          </View>
        </View>

        <Pressable testID="admin-launch-party-section" onPress={() => router.push('/admin-events')} style={styles.launchCard}>
          <View style={styles.launchIcon}><Ionicons name="ticket-outline" size={26} color={colors.lime} /></View>
          <View style={{ flex: 1 }}><Text style={styles.launchTitle}>Launch party guest list</Text><Text testID="admin-launch-rsvp-count" style={styles.launchMeta}>{launch ? `${launch.attendees_count} RSVPs · goal ${launch.announcement_target}` : 'View guests and early RSVP prices'}</Text></View>
          <Ionicons name="arrow-forward" size={22} color={colors.white} />
        </Pressable>

        {loading || !stats ? (
          <ActivityIndicator color={colors.coral} style={{ marginTop: 40 }} />
        ) : (
          <>
            <View style={styles.grid}>
              <StatBox label="TRAINERS" value={stats.totals.trainers} icon="medal" tint="#E8FBFF" iconColor={colors.blue} />
              <StatBox label="CLIENTS" value={stats.totals.clients} icon="people" tint="#FFE8EE" iconColor={colors.coral} />
              <StatBox label="BOOKINGS" value={stats.totals.bookings} icon="calendar" tint="#F4FFC2" iconColor={colors.limeDark} />
              <StatBox label="REVENUE PKR" value={`Rs.${stats.totals.revenue_pkr.toLocaleString()}`} icon="trending-up" tint="#F3E8FF" iconColor={colors.purple} isCurrency />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Bookings by status</Text>
              <StatusRow label="Pending" val={stats.bookings_by_status.pending} color={colors.warning} />
              <StatusRow label="Accepted" val={stats.bookings_by_status.accepted} color={colors.limeDark} />
              <StatusRow label="Completed" val={stats.bookings_by_status.completed} color={colors.blue} />
              <StatusRow label="Rejected" val={stats.bookings_by_status.rejected} color={colors.error} />
              <StatusRow label="Cancelled" val={stats.bookings_by_status.cancelled} color={colors.textMuted} />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Engagement</Text>
              <View style={styles.engagementRow}>
                <View style={[styles.engBox, { backgroundColor: '#F4FFC2' }]}>
                  <Text style={styles.engNum}>{stats.trainers.booked}</Text>
                  <Text style={styles.engLbl}>Trainers with clients</Text>
                </View>
                <View style={[styles.engBox, { backgroundColor: '#FFE8EE' }]}>
                  <Text style={styles.engNum}>{stats.trainers.idle}</Text>
                  <Text style={styles.engLbl}>Idle trainers · needs help</Text>
                </View>
              </View>
              <View style={styles.engagementRow}>
                <View style={[styles.engBox, { backgroundColor: '#E8FBFF' }]}>
                  <Text style={styles.engNum}>{stats.clients.active}</Text>
                  <Text style={styles.engLbl}>Booking clients</Text>
                </View>
                <View style={[styles.engBox, { backgroundColor: '#F7F7F5' }]}>
                  <Text style={styles.engNum}>{stats.clients.idle}</Text>
                  <Text style={styles.engLbl}>Signed up · not booked yet</Text>
                </View>
              </View>
            </View>

            {pendingPay.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Pending payments</Text>
                {pendingPay.slice(0, 10).map((b) => (
                  <View key={b.booking_id} style={styles.idleRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.idleName}>{b.client_name} → {b.trainer_name}</Text>
                      <Text style={styles.idleMeta}>
                        Rs. {b.rate?.toLocaleString?.() ?? b.rate} · accepted {new Date(b.created_at).toLocaleDateString()}
                      </Text>
                    </View>
                    <Text style={[styles.idleMeta, { color: colors.warning, fontFamily: 'Montserrat_700Bold' }]}>UNPAID</Text>
                  </View>
                ))}
              </View>
            )}

            {recent.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Recent bookings</Text>
                {recent.slice(0, 15).map((b) => (
                  <View key={b.booking_id} style={styles.idleRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.idleName}>{b.client_name} → {b.trainer_name}</Text>
                      <Text style={styles.idleMeta}>
                        {b.session_type} · Rs. {b.rate?.toLocaleString?.() ?? b.rate} · {new Date(b.created_at).toLocaleDateString()}
                      </Text>
                    </View>
                    <Text style={[styles.idleMeta, { textTransform: 'uppercase', fontFamily: 'Montserrat_700Bold' }]}>{b.status}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Manage users</Text>
              <Pressable
                testID="admin-manage-users"
                onPress={() => router.push('/admin-users')}
                style={styles.idleRow}
              >
                <Ionicons name="people" size={20} color={colors.text} />
                <Text style={[styles.idleName, { flex: 1, marginLeft: 8 }]}>All users (trainers + clients)</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            </View>

            {idleTrainers.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Idle trainers — boost their visibility</Text>
                {idleTrainers.slice(0, 10).map((t) => (
                  <Pressable
                    key={t.user_id}
                    testID={`admin-idle-${t.user_id}`}
                    onPress={() => router.push(`/trainer/${t.user_id}`)}
                    style={styles.idleRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.idleName}>{t.name}</Text>
                      <Text style={styles.idleMeta}>{t.city} · Rs.{Math.min(t.online_rate || 999999, t.in_person_rate || 999999).toLocaleString()}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatBox({ label, value, icon, tint, iconColor, isCurrency }: any) {
  return (
    <View style={[styles.statBox, { backgroundColor: tint }]}>
      <Ionicons name={icon} size={18} color={iconColor} />
      <Text style={isCurrency ? styles.statNumSm : styles.statNum} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.statLbl}>{label}</Text>
    </View>
  );
}

function StatusRow({ label, val, color }: any) {
  return (
    <View style={styles.statusRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.statusLbl}>{label}</Text>
      <Text style={styles.statusVal}>{val}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', padding: spacing['2xl'] },
  kicker: { ...type.overline, color: colors.textMuted },
  title: { ...type.h2, color: colors.text, marginTop: 4, maxWidth: 180 },
  name: { ...type.small, color: colors.textMuted, marginTop: 4 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFE5E5', paddingHorizontal: 14, paddingVertical: 10 },
  logoutText: { color: colors.error, fontFamily: 'Montserrat_600SemiBold', fontSize: 13 },
  viewAppBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bgSoft, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colors.border },
  viewAppText: { color: colors.text, fontFamily: 'Montserrat_600SemiBold', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: spacing['2xl'] },
  statBox: { flexBasis: '48%', flexGrow: 1, padding: 14, gap: 4, minWidth: 0, ...shadow.soft },
  statNum: { fontFamily: 'Montserrat_700Bold', fontSize: 24, color: colors.text, marginTop: 4 },
  statNumSm: { fontFamily: 'Montserrat_700Bold', fontSize: 15, color: colors.text, marginTop: 4 },
  statLbl: { fontFamily: 'Montserrat_600SemiBold', fontSize: 10, color: colors.textMuted, letterSpacing: 1.2 },
  section: { padding: spacing['2xl'], gap: 8 },
  sectionTitle: { ...type.h3, color: colors.text, marginBottom: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: colors.border },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusLbl: { flex: 1, ...type.body, color: colors.text },
  statusVal: { ...type.h3, color: colors.text },
  engagementRow: { flexDirection: 'row', gap: 8 },
  engBox: { flex: 1, padding: 14, gap: 4 },
  engNum: { fontFamily: 'Montserrat_700Bold', fontSize: 28, color: colors.text },
  engLbl: { ...type.small, color: colors.textMuted },
  idleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: colors.border },
  idleName: { fontFamily: 'Montserrat_600SemiBold', color: colors.text, fontSize: 14 },
  idleMeta: { ...type.small, color: colors.textMuted, marginTop: 2 },
  launchCard: { marginHorizontal: spacing['2xl'], marginBottom: spacing['2xl'], padding: spacing.lg, backgroundColor: colors.text, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  launchIcon: { width: 32, alignItems: 'center' }, launchTitle: { ...type.h3, color: colors.white }, launchMeta: { ...type.small, color: colors.white, opacity: 0.75, marginTop: spacing.xs },
});
