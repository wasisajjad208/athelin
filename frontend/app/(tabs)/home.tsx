import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiGet, Trainer } from '../../src/api';
import { useAuth } from '../../src/auth';
import { TrainerCard } from '../../src/components/TrainerCard';
import { colors, radius, spacing, type } from '../../src/theme';
import { VerificationBanner } from '../../src/components/VerificationBanner';
import { AthlenEvent, LAUNCH_EVENT_ID } from '../../src/events';
import { useResponsiveLayout } from '../../src/useResponsiveLayout';

const DEFAULT_CITIES = ['All', 'Karachi'];

export default function Home() {
  const router = useRouter();
  const { columns, cardWidth } = useResponsiveLayout();
  const { user } = useAuth();
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState('All');
  const [cities, setCities] = useState<string[]>(DEFAULT_CITIES);
  const [refreshing, setRefreshing] = useState(false);
  const [launch, setLaunch] = useState<AthlenEvent | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [cityList, list, events] = await Promise.all([
        apiGet<string[]>('/cities').catch(() => []),
        apiGet<Trainer[]>(`/trainers${city === 'All' ? '' : `?city=${city}`}`),
        apiGet<AthlenEvent[]>('/events'),
      ]);
      if (cityList && cityList.length) setCities(['All', ...cityList]);
      setTrainers(list);
      setLaunch(events.find((event) => event.event_id === LAUNCH_EVENT_ID) ?? null); setError('');
    } catch (e: any) { setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [city]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    load();
  }, [load]));

  const featured = trainers.filter((t) => t.featured);
  const nearby = trainers.filter((t) => !t.featured);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={styles.page}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greet}>HELLO{user?.name ? `, ${user.name.split(' ')[0].toUpperCase()}` : ''}</Text>
            <Text style={styles.title}>Find your next coach.</Text>
          </View>
          {user?.role === 'trainer' && (
            <Pressable
              testID="home-trainer-dashboard"
              onPress={() => router.push('/dashboard')}
              style={[styles.iconBtn, { marginRight: 6 }]}
            >
              <Ionicons name="grid" size={20} color={colors.text} />
            </Pressable>
          )}
          {user?.role === 'admin' && (
            <Pressable
              testID="home-admin-dashboard"
              onPress={() => router.push('/admin')}
              style={[styles.iconBtn, { marginRight: 6 }]}
            >
              <Ionicons name="shield-checkmark" size={20} color={colors.text} />
            </Pressable>
          )}
          <Pressable
            testID="home-favorites"
            onPress={() => router.push('/favorites')}
            style={styles.iconBtn}
          >
            <Ionicons name="heart" size={22} color={colors.coral} />
          </Pressable>
        </View>

        <VerificationBanner scope="home" />
        {!!error && <Pressable testID="home-retry" onPress={load} style={{ padding: spacing.lg, minHeight: 44 }}><Text testID="home-error" style={{ color: colors.error }}>{error} · Tap to retry</Text></Pressable>}

        <Pressable
          testID="home-search-bar"
          onPress={() => router.push('/(tabs)/search')}
          style={styles.searchBar}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontWeight: '500' }}>Search trainers, specialties…</Text>
        </Pressable>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {cities.map((c) => (
            <Pressable
              key={c}
              testID={`home-city-${c}`}
              onPress={() => setCity(c)}
              style={[styles.chip, city === c && styles.chipActive]}
            >
              <Text style={[styles.chipText, city === c && { color: '#fff' }]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.coral} />
        ) : (
          <>
            <Pressable
              testID="home-events-banner"
              onPress={() => router.push('/events')}
              style={styles.eventsBanner}
            >
              <View style={styles.eventsLeft}>
                <Text style={styles.eventsKicker}>UPCOMING · KARACHI</Text>
                <Text testID="home-launch-title" style={styles.eventsTitle}>{launch?.title ?? 'Launch party coming soon'}</Text>
                <Text testID="home-launch-offer" style={styles.eventsSub}>PKR 5,000 · First 25 RSVPs get 25% off</Text>
                <Text testID="home-launch-progress" style={styles.eventsSub}>{launch ? `${launch.attendees_count} / ${launch.announcement_target} guests · ${launch.starts_at ? 'Date announced' : 'Date announced at 100 guests'}` : 'We’ll announce the date at 100 guests'}</Text>
              </View>
              <View style={styles.eventsIcon}>
                <Ionicons name="flame" size={28} color="#fff" />
              </View>
            </Pressable>

            <View style={styles.sectionHdr}>
              <Text style={styles.sectionTitle}>Featured Trainers</Text>
              <Ionicons name="flash" size={18} color={colors.coral} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing['2xl'], gap: 12 }}>
              {featured.map((t) => (
                <TrainerCard key={t.user_id} trainer={t} wide />
              ))}
              {featured.length === 0 && (
                <Text style={{ color: colors.textMuted, padding: 24 }}>No featured trainers yet</Text>
              )}
            </ScrollView>

            <View style={styles.sectionHdr}>
              <Text style={styles.sectionTitle}>Nearby in {city === 'All' ? 'Pakistan' : city}</Text>
            </View>
            <View style={styles.trainerGrid}>
              {nearby.map((t) => (
                <View key={t.user_id} style={{ width: columns > 1 ? cardWidth : '100%' }}><TrainerCard trainer={t} /></View>
              ))}
              {nearby.length === 0 && (
                <Text style={{ color: colors.textMuted, padding: 24 }}>No trainers yet</Text>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 1160, alignSelf: 'center' },
  trainerGrid: { paddingHorizontal: spacing['2xl'], gap: 16, paddingBottom: 100, flexDirection: 'row', flexWrap: 'wrap' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing['2xl'], paddingBottom: spacing.md },
  greet: { ...type.overline, color: colors.textMuted },
  title: { ...type.h2, color: colors.text, marginTop: 4 },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    marginHorizontal: spacing['2xl'],
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgSoft,
    paddingHorizontal: spacing.xl,
    paddingVertical: 14,
    borderRadius: radius.lg,
  },
  chipRow: { paddingHorizontal: spacing['2xl'], paddingTop: spacing.xl, paddingBottom: spacing.md, gap: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.bgSoft },
  chipActive: { backgroundColor: colors.text },
  chipText: { color: colors.text, fontWeight: '500', fontSize: 13 },
  sectionHdr: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['2xl'],
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionTitle: { ...type.h3, color: colors.text },
  eventsBanner: {
    marginHorizontal: spacing['2xl'],
    marginTop: spacing.xl,
    backgroundColor: '#11001C',
    borderRadius: radius['2xl'],
    padding: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    overflow: 'hidden',
  },
  eventsLeft: { flex: 1, gap: 4 },
  eventsKicker: { fontSize: 10, fontWeight: '600', color: '#CCFF00', letterSpacing: 2 },
  eventsTitle: { fontSize: 18, fontWeight: '600', color: '#fff' },
  eventsSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '600' },
  eventsIcon: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: '#FF4D6D', alignItems: 'center', justifyContent: 'center',
  },
});
