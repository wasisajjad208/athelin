import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { apiGet, apiDelete } from '../src/api';
import { colors, spacing, type } from '../src/theme';
import { appAlert as Alert, confirm, notify } from '../src/confirm';

type AdminUser = {
  user_id: string;
  email: string;
  name: string;
  role: 'trainer' | 'client' | 'admin';
  avatar_url?: string | null;
  completed_sessions?: number;
  gross_pkr?: number;
  platform_fee_pkr?: number;
  net_pkr?: number;
  paid_sessions?: number;
  spent_pkr?: number;
};

export default function AdminUsers() {
  const router = useRouter();
  const [tab, setTab] = useState<'all' | 'trainer' | 'client'>('all');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<string | null>(null);
  const removalLock = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = tab === 'all' ? '' : `?role=${tab}`;
      const r = await apiGet<AdminUser[]>(`/admin/users${q}`);
      setUsers(r);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally { setLoading(false); }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const remove = async (u: AdminUser) => {
    if (removalLock.current) return;
    if (u.role === 'admin') {
      notify('Not allowed', 'Admin accounts cannot be deleted.');
      return;
    }
    removalLock.current = true;
    const ok = await confirm(
      `Delete ${u.name}?`,
      `Role: ${u.role.toUpperCase()} — ${u.email}\n\nAll bookings, posts, comments, chats, and reviews linked to this account will be removed. This cannot be undone.`,
      { confirmText: 'Delete', destructive: true }
    );
    if (!ok) { removalLock.current = false; return; }
    setRemoving(u.user_id);
    try {
      await apiDelete(`/admin/users/${u.user_id}`);
      setUsers((prev) => prev.filter((x) => x.user_id !== u.user_id));
    } catch (e: any) { notify('Error', e.message); }
    finally { setRemoving(null); removalLock.current = false; }
  };

  const trainerCount = users.filter((u) => u.role === 'trainer').length;
  const clientCount = users.filter((u) => u.role === 'client').length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={styles.header}>
        <Pressable testID="admin-users-back" onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>ADMIN</Text>
          <Text style={styles.title}>All Users</Text>
        </View>
        <Text style={styles.countPill}>{users.length}</Text>
      </View>
      <View style={styles.tabs}>
        {(['all', 'trainer', 'client'] as const).map((t) => (
          <Pressable
            key={t}
            testID={`tab-${t}`}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === t && { color: '#fff' }]}>
              {t === 'all' ? `ALL · ${trainerCount + clientCount}` : t === 'trainer' ? `TRAINERS` : `CLIENTS`}
            </Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator color={colors.coral} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(u) => u.user_id}
          contentContainerStyle={{ padding: spacing['2xl'], gap: 8, paddingBottom: 40 }}
          renderItem={({ item }) => {
            const isTrainer = item.role === 'trainer';
            const isClient = item.role === 'client';
            return (
              <View testID={`admin-user-${item.user_id}`} style={styles.row}>
                <Pressable
                  testID={`admin-user-profile-${item.user_id}`}
                  disabled={!isTrainer}
                  style={{ flex: 1 }}
                  onPress={() => isTrainer && router.push(`/trainer/${item.user_id}`)}
                >
                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                    <View style={[styles.rolePill, isTrainer && { backgroundColor: '#F4FFC2' }, isClient && { backgroundColor: '#FFE8EE' }, item.role === 'admin' && { backgroundColor: colors.text }]}>
                      <Text style={[styles.roleText, item.role === 'admin' && { color: '#fff' }]}>{item.role.toUpperCase()}</Text>
                    </View>
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>{item.email}</Text>
                  {isTrainer && (
                    <View style={styles.earningsBox}>
                      <View style={styles.earningsCell}>
                        <Text style={styles.earnLbl}>SESSIONS</Text>
                        <Text style={styles.earnVal}>{item.completed_sessions ?? 0}</Text>
                      </View>
                      <View style={styles.earningsCell}>
                        <Text style={styles.earnLbl}>GROSS</Text>
                        <Text style={styles.earnVal}>Rs.{(item.gross_pkr ?? 0).toLocaleString()}</Text>
                      </View>
                      <View style={styles.earningsCell}>
                        <Text style={styles.earnLbl}>FEE 10%</Text>
                        <Text style={[styles.earnVal, { color: colors.error }]}>Rs.{(item.platform_fee_pkr ?? 0).toLocaleString()}</Text>
                      </View>
                      <View style={styles.earningsCell}>
                        <Text style={styles.earnLbl}>NET</Text>
                        <Text style={[styles.earnVal, { color: colors.limeDark }]}>Rs.{(item.net_pkr ?? 0).toLocaleString()}</Text>
                      </View>
                    </View>
                  )}
                  {isClient && (
                    <View style={styles.earningsBox}>
                      <View style={styles.earningsCell}>
                        <Text style={styles.earnLbl}>PAID SESSIONS</Text>
                        <Text style={styles.earnVal}>{item.paid_sessions ?? 0}</Text>
                      </View>
                      <View style={styles.earningsCell}>
                        <Text style={styles.earnLbl}>SPENT</Text>
                        <Text style={styles.earnVal}>Rs.{(item.spent_pkr ?? 0).toLocaleString()}</Text>
                      </View>
                    </View>
                  )}
                </Pressable>
                {item.role !== 'admin' && (
                  <Pressable testID={`admin-delete-${item.user_id}`} disabled={!!removing} onPress={() => remove(item)} hitSlop={12} style={styles.trashBtn}>
                    {removing === item.user_id ? <ActivityIndicator color={colors.error} /> : <Ionicons name="trash-outline" size={18} color={colors.error} />}
                  </Pressable>
                )}
              </View>
            );
          }}
          ListEmptyComponent={<Text style={{ textAlign: 'center', color: colors.textMuted, padding: 40 }}>No users</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing['2xl'], paddingTop: spacing.md, paddingBottom: spacing.sm },
  back: { width: 40, height: 40, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  kicker: { ...type.overline, color: colors.textMuted },
  title: { ...type.h2, color: colors.text },
  countPill: { fontFamily: 'Montserrat_700Bold', fontSize: 18, color: colors.text, backgroundColor: '#F4FFC2', paddingHorizontal: 12, paddingVertical: 6 },
  tabs: { flexDirection: 'row', backgroundColor: colors.bgSoft, marginHorizontal: spacing['2xl'], padding: 4, gap: 4, marginBottom: spacing.sm },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10 },
  tabActive: { backgroundColor: colors.text },
  tabText: { fontFamily: 'Montserrat_600SemiBold', color: colors.text, fontSize: 11, letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: spacing.md, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontFamily: 'Montserrat_700Bold', color: colors.text, fontSize: 15, flexShrink: 1 },
  rolePill: { paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.bgSoft },
  roleText: { fontFamily: 'Montserrat_700Bold', fontSize: 9, color: colors.text, letterSpacing: 1 },
  meta: { ...type.small, color: colors.textMuted, marginTop: 2 },
  earningsBox: { flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' },
  earningsCell: { backgroundColor: colors.bgSoft, paddingHorizontal: 8, paddingVertical: 6, flexGrow: 1, flexBasis: '22%' },
  earnLbl: { fontFamily: 'Montserrat_600SemiBold', fontSize: 8, letterSpacing: 0.8, color: colors.textMuted },
  earnVal: { fontFamily: 'Montserrat_700Bold', fontSize: 13, color: colors.text, marginTop: 2 },
  trashBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSoft },
});
