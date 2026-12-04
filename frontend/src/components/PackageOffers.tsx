import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { apiGet } from '../api';
import { PackageOffer } from '../packages';
import { useAuth } from '../auth';
import { pkr } from '../events';
import { colors, spacing, type } from '../theme';

export function PackageOffers({ trainerId, own }: { trainerId: string; own: boolean }) {
  const router = useRouter(); const { user } = useAuth();
  const { packageSessions } = useLocalSearchParams<{ packageSessions?: string }>();
  const [offers, setOffers] = useState<PackageOffer[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  useFocusEffect(useCallback(() => { let active = true; apiGet<PackageOffer[]>(`/trainers/${trainerId}/packages`).then((data) => { if (active) { setOffers(data); setError(''); } }).catch((e) => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [trainerId]));
  return <View style={styles.section}>
    <View style={styles.heading}><Text style={styles.title}>Monthly packages</Text>{own && <Pressable testID="detail-edit-packages" onPress={() => router.push('/package-settings')} style={styles.edit}><Text style={styles.link}>Edit packages</Text></Pressable>}</View>
    <Text style={styles.meta}>One package. Your selected dates. One total payment.</Text>
    {loading && <ActivityIndicator color={colors.coral} />}
    {!!error && <Text testID="package-offers-error" style={styles.error}>{error}</Text>}
    {!loading && !offers.length && <Text testID="package-offers-empty" style={styles.meta}>{own ? 'Set your 4, 6, and 12-session prices to offer packages.' : 'This trainer has not published monthly packages yet.'}</Text>}
    {offers.map((offer) => <View key={offer.offer_id} testID={`package-offer-${offer.offer_id}`} style={[styles.card, String(offer.sessions) === packageSessions && styles.selected]}>
      <View style={styles.heading}><Text style={styles.count}>{offer.sessions} sessions</Text><Text style={styles.price}>{pkr(offer.price_pkr)}</Text></View>
      <Text style={styles.meta}>{offer.session_type === 'online' ? 'Online coaching' : 'In-person training'} · 60 min each</Text>
      {!own && (!user || user.role === 'client') && <Pressable testID={`choose-package-${offer.offer_id}`} onPress={() => user ? router.push({ pathname: '/package-booking/[trainerId]', params: { trainerId, offerId: offer.offer_id } }) : router.push('/login')} style={styles.cta}><Text style={styles.ctaText}>Choose dates</Text><Ionicons name="arrow-forward" size={18} color={colors.white} /></Pressable>}
    </View>)}
  </View>;
}
const styles = StyleSheet.create({
  section: { marginTop: spacing['2xl'], gap: spacing.md }, heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }, title: { ...type.h2, color: colors.text },
  edit: { minHeight: 44, justifyContent: 'center' }, link: { ...type.small, color: colors.coral }, meta: { ...type.body, color: colors.textMuted }, card: { padding: spacing.lg, gap: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: 18, backgroundColor: colors.bgSoft }, selected: { borderColor: colors.coral },
  count: { ...type.h3, color: colors.text }, price: { ...type.h3, color: colors.text }, cta: { backgroundColor: colors.coral, minHeight: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md }, ctaText: { ...type.h3, color: colors.white }, error: { ...type.body, color: colors.error },
});