import { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, Pressable, FlatList, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { apiGet, Trainer } from '../../src/api';
import { TrainerCard } from '../../src/components/TrainerCard';
import { colors, radius, spacing, type } from '../../src/theme';
import { useResponsiveLayout } from '../../src/useResponsiveLayout';

const CITIES = ['All', 'Karachi'];
const TYPES = [
  { k: 'all', l: 'Any' },
  { k: 'online', l: 'Online' },
  { k: 'in_person', l: 'In-person' },
];
const SPECS = [
  'All', 'Fat Loss', 'Muscle Gain', 'Strength', 'Yoga', 'Pilates',
  'HIIT', 'CrossFit', 'Boxing', 'Football', 'Cricket', 'Basketball',
  'Tennis', 'Swimming', 'Nutrition', 'Rehab', 'Calisthenics', 'MMA', 'Running',
];
const BUDGETS = [
  { l: 'Any', max: undefined },
  { l: '<2k', max: 2000 },
  { l: '<3k', max: 3000 },
  { l: '<5k', max: 5000 },
];

export default function Search() {
  const { columns, cardWidth } = useResponsiveLayout();
  const [q, setQ] = useState('');
  const [city, setCity] = useState('All');
  const [typ, setTyp] = useState('all');
  const [spec, setSpec] = useState('All');
  const [budget, setBudget] = useState<number | undefined>(undefined);
  const [results, setResults] = useState<Trainer[]>([]);
  const [cities, setCities] = useState<string[]>(CITIES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('search', q);
      if (city !== 'All') params.set('city', city);
      if (typ !== 'all') params.set('session_type', typ);
      if (spec !== 'All') params.set('specialization', spec);
      if (budget !== undefined) params.set('max_rate', String(budget));
      const [list, cityList] = await Promise.all([
        apiGet<Trainer[]>(`/trainers?${params.toString()}`),
        apiGet<string[]>('/cities').catch(() => []),
      ]);
      if (request !== sequence.current) return;
      setResults(list); setError('');
      if (cityList && cityList.length) setCities(['All', ...cityList]);
    } catch (e: any) { if (request === sequence.current) setError(e.message);
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [q, city, typ, spec, budget]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            testID="search-input"
            value={q}
            onChangeText={setQ}
            placeholder="Trainer name or specialty (e.g. yoga, boxing)…"
            placeholderTextColor={colors.textMuted}
            style={{ flex: 1, fontSize: 15, color: colors.text, fontWeight: '500' }}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {cities.map((c) => (
            <Pressable key={c} testID={`search-city-${c}`} onPress={() => setCity(c)} style={[styles.pill, city === c && styles.pillDark]}>
              <Text style={[styles.pillText, city === c && { color: '#fff' }]}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {SPECS.map((s) => (
            <Pressable key={s} testID={`search-spec-${s}`} onPress={() => setSpec(s)} style={[styles.pill, spec === s && styles.pillPurple]}>
              <Text style={[styles.pillText, spec === s && { color: '#fff' }]}>{s}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {TYPES.map((t) => (
            <Pressable key={t.k} testID={`search-type-${t.k}`} onPress={() => setTyp(t.k)} style={[styles.pill, typ === t.k && styles.pillBlue]}>
              <Text style={[styles.pillText, typ === t.k && { color: '#fff' }]}>{t.l}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {BUDGETS.map((b) => (
            <Pressable key={b.l} testID={`search-budget-${b.l}`} onPress={() => setBudget(b.max)} style={[styles.pill, budget === b.max && styles.pillCoral]}>
              <Text style={[styles.pillText, budget === b.max && { color: '#fff' }]}>{b.l}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {!!error && <Pressable testID="search-retry" onPress={load} style={styles.retry}><Text testID="search-error" style={styles.error}>{error} · Retry</Text></Pressable>}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.coral} />
      ) : (
        <FlatList
          key={columns}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? styles.columns : undefined}
          data={results}
          keyExtractor={(t) => t.user_id}
          contentContainerStyle={styles.results}
          renderItem={({ item }) => <View style={{ width: cardWidth }}><TrainerCard trainer={item} /></View>}
          ListEmptyComponent={<Text style={{ textAlign: 'center', color: colors.textMuted, padding: 32 }}>No trainers match your filters</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing['2xl'], gap: 10, width: '100%', maxWidth: 1160, alignSelf: 'center' },
  results: { padding: spacing['2xl'], gap: 16, paddingBottom: 100, width: '100%', maxWidth: 1160, alignSelf: 'center' }, columns: { gap: 16, alignItems: 'stretch' },
  retry: { padding: spacing.lg, minHeight: 44 }, error: { ...type.body, color: colors.error },
  title: { ...type.h2, color: colors.text },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.bgSoft, paddingHorizontal: spacing.lg, paddingVertical: 12, borderRadius: radius.lg,
  },
  row: { gap: 8, paddingVertical: 4 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.bgSoft },
  pillDark: { backgroundColor: colors.text },
  pillBlue: { backgroundColor: colors.blue },
  pillCoral: { backgroundColor: colors.coral },
  pillPurple: { backgroundColor: colors.purple },
  pillText: { fontWeight: '500', color: colors.text, fontSize: 13 },
});
