import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { apiGet } from '../src/api';
import { useAuth } from '../src/auth';
import { PackageBooking, packageStatus } from '../src/packages';
import { pkr } from '../src/events';
import { PackageHeader, ps } from '../src/components/PackageUI';
import { colors } from '../src/theme';

export default function Monthly() {
  const router = useRouter(); const { user } = useAuth();
  const [items, setItems] = useState<PackageBooking[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [tab, setTab] = useState('All');
  const trainer = user?.role === 'trainer';
  const load = useCallback(async () => { if (!user) return; try { setItems(await apiGet<PackageBooking[]>('/package-bookings')); setError(''); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }, [user?.user_id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (user === null) return <Redirect href="/login" />;
  const active = items.filter((item) => ['accepted', 'ongoing'].includes(item.status));
  const visible = items.filter((item) => tab === 'All' || (tab === 'Requests' ? item.status === 'pending' : tab === 'Ongoing' ? ['accepted', 'ongoing'].includes(item.status) : item.status === 'completed'));
  return <SafeAreaView style={ps.screen}><PackageHeader title={trainer ? 'My clients & packages' : 'My training packages'} id="monthly-back" />
    <ScrollView contentContainerStyle={ps.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { setLoading(true); load(); }} />}>
      {trainer ? <>
        <View testID="trainer-package-stats" style={ps.row}>{[['Clients', new Set(active.map((p) => p.client_id)).size], ['Ongoing', active.length], ['Completed', items.filter((p) => p.status === 'completed').length]].map(([label, count]) => <View key={label} style={[ps.card, ps.flex]}><Text testID={`package-stat-${String(label).toLowerCase()}`} style={ps.count}>{count}</Text><Text style={ps.small}>{label}</Text></View>)}</View>
        <Pressable testID="monthly-manage-offers" onPress={() => router.push('/package-settings')} style={ps.button}><Ionicons name="options-outline" color={colors.white} size={20} /><Text style={ps.buttonText}>Set package prices</Text></Pressable>
      </> : user?.role === 'client' && <View style={ps.card}><Text style={ps.h3}>Build a consistent routine</Text><Text style={ps.body}>Find coaches offering your preferred package. Choose all your dates, then send one request.</Text><View style={ps.wrap}>{[4, 6, 12].map((count) => <Pressable key={count} testID={`monthly-find-${count}`} onPress={() => router.push({ pathname: '/(tabs)/search', params: { packageSessions: String(count) } })} style={ps.chip}><Text style={ps.chipText}>{count} sessions</Text></Pressable>)}</View></View>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ps.wrap}>{['All', 'Requests', 'Ongoing', 'Completed'].map((label) => <Pressable key={label} testID={`package-filter-${label.toLowerCase()}`} onPress={() => setTab(label)} style={[ps.chip, tab === label && ps.chipActive]}><Text style={[ps.chipText, tab === label && ps.chipTextActive]}>{label}</Text></Pressable>)}</ScrollView>
      {!!error && <Pressable testID="monthly-retry" onPress={load}><Text testID="monthly-error" style={ps.error}>{error} · Retry</Text></Pressable>}
      {loading && <ActivityIndicator color={colors.coral} />}
      {!loading && !visible.length && <View testID="monthly-empty" style={ps.empty}><Ionicons name="calendar-outline" size={38} color={colors.textMuted} /><Text style={ps.body}>{trainer ? 'Package requests and client progress will appear here.' : 'Your package bookings will appear here.'}</Text></View>}
      {visible.map((item) => <Pressable key={item.package_booking_id} testID={`package-card-${item.package_booking_id}`} onPress={() => router.push(`/package/${item.package_booking_id}`)} style={ps.card}>
        <View style={ps.row}><Text style={ps.h3}>{trainer ? item.client_name : item.trainer_name}</Text><Ionicons name="arrow-forward" size={20} color={colors.text} /></View>
        <Text style={ps.body}>{item.session_count} sessions · {item.session_type === 'online' ? 'Online' : 'In person'}</Text><View style={ps.row}><Text style={ps.small}>{packageStatus(item.status)}</Text><Text style={ps.h3}>{pkr(item.total_price_pkr)}</Text></View>
        <Text testID={`package-progress-${item.package_booking_id}`} style={ps.small}>{item.completed_count} of {item.session_count} sessions completed</Text>
      </Pressable>)}
    </ScrollView>
  </SafeAreaView>;
}