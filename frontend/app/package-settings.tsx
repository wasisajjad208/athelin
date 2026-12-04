import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useFocusEffect } from 'expo-router';
import { apiGet, apiPut } from '../src/api';
import { useAuth } from '../src/auth';
import { PackageOffer } from '../src/packages';
import { PackageHeader, ps } from '../src/components/PackageUI';
import { colors } from '../src/theme';

type Draft = { sessions: 4 | 6 | 12; session_type: 'online' | 'in_person'; price: string; enabled: boolean };
const defaults = (): Draft[] => (['online', 'in_person'] as const).flatMap((kind) => ([4, 6, 12] as const).map((sessions) => ({ sessions, session_type: kind, price: '', enabled: false })));

export default function PackageSettings() {
  const { user } = useAuth(); const [drafts, setDrafts] = useState<Draft[]>(defaults); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const lock = useRef(false); const [error, setError] = useState(''); const [saved, setSaved] = useState(false);
  const load = useCallback(async () => { try { const offers = await apiGet<PackageOffer[]>('/trainer-packages'); setDrafts(defaults().map((d) => { const found = offers.find((o) => o.sessions === d.sessions && o.session_type === d.session_type); return found ? { ...d, enabled: found.enabled, price: String(found.price_pkr) } : d; })); setError(''); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }, []);
  useFocusEffect(useCallback(() => { if (user?.role === 'trainer') load(); }, [load, user?.role]));
  if (user === null) return <Redirect href="/login" />;
  if (user && user.role !== 'trainer') return <Redirect href="/monthly" />;
  const update = (index: number, value: Partial<Draft>) => { setSaved(false); setDrafts((items) => items.map((d, i) => i === index ? { ...d, ...value } : d)); };
  const save = async () => {
    if (lock.current) return;
    if (drafts.some((d) => d.enabled && (!/^\d+$/.test(d.price) || Number(d.price) <= 0))) { setError('Enter a total price in PKR for every enabled package.'); return; }
    lock.current = true; setSaving(true); setError('');
    try { await apiPut('/trainer-packages', { offers: drafts.map((d) => ({ sessions: d.sessions, session_type: d.session_type, enabled: d.enabled, price_pkr: Number(d.price) || 0 })) }); setSaved(true); }
    catch (e: any) { setError(e.message); }
    finally { lock.current = false; setSaving(false); }
  };
  return <SafeAreaView style={ps.screen}><KeyboardAvoidingView style={ps.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><PackageHeader title="Your package prices" />
    <ScrollView contentContainerStyle={ps.content} keyboardShouldPersistTaps="handled">
      <Text style={ps.body}>Choose which packages you offer. Set the full package price—not a per-session rate. Existing bookings keep their agreed price.</Text>
      {loading ? <ActivityIndicator color={colors.coral} /> : drafts.map((draft, index) => <View key={`${draft.session_type}-${draft.sessions}`} style={ps.card}>
        <View style={ps.row}><View style={ps.flex}><Text style={ps.h3}>{draft.sessions} sessions</Text><Text style={ps.small}>{draft.session_type === 'online' ? 'Online coaching' : 'In-person training'}</Text></View><Switch testID={`offer-enabled-${draft.session_type}-${draft.sessions}`} value={draft.enabled} onValueChange={(enabled) => update(index, { enabled })} trackColor={{ false: colors.bgMuted, true: colors.coral }} /></View>
        <Text style={ps.small}>TOTAL PACKAGE PRICE · PKR</Text><TextInput testID={`offer-price-${draft.session_type}-${draft.sessions}`} accessibilityLabel={`${draft.sessions} ${draft.session_type} total price`} value={draft.price} onChangeText={(price) => update(index, { price: price.replace(/\D/g, '') })} keyboardType="number-pad" placeholder="e.g. 12000" placeholderTextColor={colors.textMuted} style={ps.input} maxLength={8} />
      </View>)}
      {!!error && <Text testID="package-settings-error" style={ps.error}>{error}</Text>}
      {saved && <Text testID="package-settings-saved" style={ps.h3}>Package prices saved.</Text>}
      <Pressable testID="package-settings-save" disabled={loading || saving} onPress={save} style={[ps.button, (loading || saving) && ps.disabled]}>{saving ? <ActivityIndicator color={colors.white} /> : <Text style={ps.buttonText}>Save packages</Text>}</Pressable>
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}