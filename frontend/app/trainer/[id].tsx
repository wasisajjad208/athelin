import { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Image, Pressable, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { apiDelete, apiGet, apiPost, Review, Trainer } from '../../src/api';
import { useAuth } from '../../src/auth';
import { colors, radius, shadow, spacing, type } from '../../src/theme';
import { appAlert as Alert } from '../../src/confirm';
import { TrainingVenueCard } from '../../src/components/TrainingVenueCard';
import { startingRate } from '../../src/pricing';
import { PackageOffers } from '../../src/components/PackageOffers';

export default function TrainerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const isOwn = user?.user_id === id;
  const [trainer, setTrainer] = useState<Trainer | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [fav, setFav] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const favLock = useRef(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const requests: Promise<any>[] = [
        apiGet<Trainer>(`/trainers/${id}`),
        apiGet<Review[]>(`/trainers/${id}/reviews`),
      ];
      if (user) requests.push(apiGet<Trainer[]>('/favorites').catch(() => []));
      const [t, rvs, favs] = await Promise.all(requests);
      setTrainer(t as Trainer);
      setReviews(rvs as Review[]);
      if (favs) setFav(((favs as Trainer[]) || []).some((x) => x.user_id === id));
      setError('');
    } catch (e: any) { setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useFocusEffect(useCallback(() => { load().catch((e) => Alert.alert('Could not load trainer', e.message)); }, [load]));

  const toggleFav = async () => {
    if (!user) return router.push('/login');
    if (favLock.current) return;
    favLock.current = true; setFavBusy(true);
    // optimistic
    setFav((v) => !v);
    try {
      const r = fav ? await apiDelete<{ favorited: boolean }>(`/favorites/${id}`) : await apiPost<{ favorited: boolean }>(`/favorites/${id}`);
      setFav(r.favorited);
    } catch (e: any) {
      setFav((v) => !v); // revert
      Alert.alert('Error', e.message);
    } finally { favLock.current = false; setFavBusy(false); }
  };

  if (loading || !trainer) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
        {error ? <Pressable testID="detail-error-back" onPress={() => router.back()} style={{ padding: spacing.xl }}><Text testID="detail-load-error" style={{ color: colors.error }}>{error} · Go back</Text></Pressable> : <ActivityIndicator color={colors.coral} />}
      </SafeAreaView>
    );
  }

  const lowestRate = startingRate(trainer);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }}>
        <View style={styles.heroWrap}>
          <Image
            source={{ uri: trainer.avatar_url || 'https://via.placeholder.com/800' }}
            style={styles.hero}
          />
          <View style={styles.heroOverlay} />
          <SafeAreaView style={styles.heroButtons}>
            <Pressable onPress={() => router.back()} style={styles.iconBtn} testID="detail-back">
              <Ionicons name="arrow-back" size={22} color="#fff" />
            </Pressable>
            {isOwn ? <Pressable testID="detail-edit-profile" onPress={() => router.push('/onboarding')} style={[styles.iconBtn, { width: 80, flexDirection: 'row', gap: 6 }]}><Ionicons name="create-outline" size={18} color={colors.white} /><Text style={{ color: colors.white, fontWeight: '700' }}>Edit</Text></Pressable> : <Pressable onPress={toggleFav} disabled={favBusy} style={styles.iconBtn} testID="detail-fav">
              <Ionicons name={fav ? 'heart' : 'heart-outline'} size={22} color={fav ? colors.coral : '#fff'} />
            </Pressable>}
          </SafeAreaView>
        </View>

        <View style={styles.sheet}>
          <Text style={styles.name}>{trainer.name}</Text>
          {isOwn && <Text testID="detail-your-profile" style={{ ...type.overline, color: colors.coral, marginTop: spacing.sm }}>YOUR PROFILE · PUBLIC PREVIEW</Text>}
          <View style={styles.metaRow}>
            <Ionicons name="location-sharp" size={14} color={colors.textMuted} />
            <Text style={styles.meta}>{trainer.city}, {trainer.country}</Text>
            <Text style={{ color: colors.border }}>·</Text>
            <Ionicons name="star" size={14} color={colors.purple} />
            <Text style={styles.meta}>{trainer.rating.toFixed(1)} ({trainer.reviews_count})</Text>
          </View>

          <View style={styles.badgeRow}>
            {trainer.specializations.map((s) => (
              <View key={s} style={styles.tag}>
                <Text style={styles.tagText}>{s}</Text>
              </View>
            ))}
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statNum}>{trainer.years_experience}</Text>
              <Text style={styles.statLabel}>YEARS EXP</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statNum}>{trainer.certifications.length}</Text>
              <Text style={styles.statLabel}>CERTS</Text>
            </View>
            <View style={[styles.statCard, !trainer.available && { backgroundColor: '#FFE5E5' }]}>
              <Text style={[styles.statNum, { color: trainer.available ? colors.limeDark : colors.error }]}>
                {trainer.available ? '●' : '○'}
              </Text>
              <Text style={styles.statLabel}>
                {trainer.available ? 'AVAILABLE' : 'BUSY'}
              </Text>
            </View>
          </View>

          <Text style={styles.section}>About</Text>
          <Text style={styles.bio}>{trainer.bio}</Text>

          {trainer.gym_affiliation ? (
            <Text style={styles.affil}>
              <Ionicons name="business" size={13} color={colors.textMuted} /> {trainer.gym_affiliation}
            </Text>
          ) : null}

          <Text style={styles.section}>Certifications</Text>
          {trainer.certifications.length ? (
            trainer.certifications.map((c) => (
              <View key={c} style={styles.certRow}>
                <Ionicons name="shield-checkmark" size={16} color={colors.blue} />
                <Text style={styles.certText}>{c}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.meta}>No certifications listed</Text>
          )}

          <Text style={styles.section}>Pricing</Text>
          {trainer.in_person_rate > 0 && <TrainingVenueCard name={trainer.venue_name} address={trainer.venue_address} city={trainer.city} scope="detail" />}
          <View style={styles.priceRow}>
            <View style={styles.priceCard}>
              <Ionicons name="laptop" size={20} color={colors.blue} />
              <Text style={styles.priceLabel}>Online</Text>
              <Text testID="detail-online-rate" style={styles.priceValue}>{trainer.online_rate > 0 ? `PKR ${trainer.online_rate.toLocaleString()}` : 'Not offered'}</Text>
            </View>
            <View style={styles.priceCard}>
              <Ionicons name="barbell" size={20} color={colors.coral} />
              <Text style={styles.priceLabel}>In-Person</Text>
              <Text testID="detail-inperson-rate" style={styles.priceValue}>{trainer.in_person_rate > 0 ? `PKR ${trainer.in_person_rate.toLocaleString()}` : 'Not offered'}</Text>
            </View>
          </View>

          {trainer.contact ? (
            <View style={styles.contactBox} testID="detail-contact-unlocked">
              <Ionicons name="lock-open" size={18} color={colors.limeDark} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>Contact unlocked</Text>
                <Text style={styles.meta}>WhatsApp: {trainer.contact.whatsapp || trainer.contact.phone}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.gateBox} testID="detail-contact-gated">
              <Ionicons name="lock-closed" size={18} color={colors.textMuted} />
              <Text style={{ flex: 1, color: colors.textMuted, fontWeight: '500' }}>
                Contact details stay private until the booking is paid and confirmed.
              </Text>
            </View>
          )}

          <PackageOffers trainerId={trainer.user_id} own={isOwn} />
          <Text style={styles.section}>Reviews</Text>
          {reviews.length === 0 ? (
            <Text style={styles.meta}>No reviews yet. Be the first.</Text>
          ) : (
            reviews.map((r) => (
              <View key={r.review_id} style={styles.reviewCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Ionicons key={i} name="star" size={13} color={i < r.rating ? colors.purple : colors.border} />
                  ))}
                  <Text style={{ fontWeight: '500', marginLeft: 8 }}>{r.client_name}</Text>
                </View>
                <Text style={{ color: colors.textMuted, marginTop: 6 }}>{r.comment}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {isOwn ? <SafeAreaView style={styles.footer}><Text style={{ ...type.body, color: colors.textMuted, flex: 1 }}>This is how clients see your profile.</Text><Pressable testID="detail-manage-packages" onPress={() => router.push('/monthly')} style={styles.bookBtn}><Text style={styles.bookText}>My packages</Text></Pressable></SafeAreaView> : (!user || user.role === 'client') ? <SafeAreaView style={styles.footer}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '500' }}>STARTING AT</Text>
          <Text testID="detail-starting-rate" style={{ fontWeight: '600', fontSize: 20, color: colors.text }}>
            {lowestRate === null ? 'Rates not set' : `PKR ${lowestRate.toLocaleString()}`}
          </Text>
        </View>
        <Pressable
          testID="detail-book-btn"
          accessibilityRole="button"
          disabled={lowestRate === null || !trainer.available}
          onPress={() => (user ? router.push(`/booking/${trainer.user_id}`) : router.push('/login'))}
          style={[styles.bookBtn, (lowestRate === null || !trainer.available) && { opacity: 0.5 }]}
        >
          <Text style={styles.bookText}>{lowestRate === null ? 'Rates not set' : !trainer.available ? 'Unavailable' : 'Book Session'}</Text>
        </Pressable>
      </SafeAreaView> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heroWrap: { height: 340, width: '100%', position: 'relative' },
  hero: { width: '100%', height: '100%', backgroundColor: colors.bgMuted },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.25)' },
  heroButtons: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', padding: spacing.lg },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  proBadge: {
    position: 'absolute', bottom: 60, left: 20,
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: colors.lime, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
  },
  proText: { fontWeight: '600', fontSize: 11, color: colors.limeDark, letterSpacing: 1.5 },
  sheet: {
    backgroundColor: colors.bg, marginTop: -28,
    borderTopLeftRadius: radius['3xl'], borderTopRightRadius: radius['3xl'],
    padding: spacing['2xl'],
  },
  name: { ...type.h1, fontSize: 30, color: colors.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6, flexWrap: 'wrap' },
  meta: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  tag: { backgroundColor: '#E8FBFF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  tagText: { color: colors.blue, fontWeight: '600', fontSize: 11, letterSpacing: 1 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: spacing.xl },
  statCard: { flex: 1, backgroundColor: colors.bgSoft, padding: 16, borderRadius: radius.xl, alignItems: 'center' },
  statNum: { fontWeight: '600', fontSize: 24, color: colors.text },
  statLabel: { fontSize: 10, fontWeight: '600', color: colors.textMuted, letterSpacing: 1.5, marginTop: 4 },
  section: { ...type.h3, color: colors.text, marginTop: spacing['2xl'], marginBottom: spacing.sm },
  bio: { ...type.body, color: colors.textMuted, lineHeight: 22 },
  affil: { marginTop: 8, color: colors.textMuted, fontWeight: '600', fontSize: 13 },
  certRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  certText: { color: colors.text, fontWeight: '600' },
  priceRow: { flexDirection: 'row', gap: 10 },
  priceCard: { flex: 1, backgroundColor: colors.bgSoft, padding: 16, borderRadius: radius.xl, gap: 6 },
  priceLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted, letterSpacing: 1.5 },
  priceValue: { fontSize: 18, fontWeight: '600', color: colors.text },
  contactBox: {
    marginTop: 16, backgroundColor: '#F4FFC2', padding: 14, borderRadius: radius.lg,
    flexDirection: 'row', gap: 10, alignItems: 'center',
  },
  gateBox: {
    marginTop: 16, backgroundColor: colors.bgSoft, padding: 14, borderRadius: radius.lg,
    flexDirection: 'row', gap: 10, alignItems: 'center',
  },
  reviewCard: { backgroundColor: colors.bgSoft, padding: 14, borderRadius: radius.lg, marginTop: 8 },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: spacing.xl, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.border,
  },
  bookBtn: {
    backgroundColor: colors.coral, paddingHorizontal: 28, paddingVertical: 16, borderRadius: 999,
    ...shadow.coral,
  },
  bookText: { color: '#fff', fontWeight: '600', fontSize: 15 },
});
