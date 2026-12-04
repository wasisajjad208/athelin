import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiGet, apiPost, Trainer } from '../../src/api';
import { colors, radius, shadow, spacing, type } from '../../src/theme';
import { appAlert as Alert } from '../../src/confirm';
import { VerificationBanner, useVerificationGate } from '../../src/components/VerificationBanner';
import { TrainingVenueCard } from '../../src/components/TrainingVenueCard';

const HOURS = ['07:00', '09:00', '11:00', '14:00', '17:00', '19:00', '21:00'];

function nextDays(n: number) {
  const out: { label: string; day: string; date: Date }[] = [];
  const now = new Date();
  for (let i = 0; i < n; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    out.push({
      label: d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
      day: String(d.getDate()),
      date: d,
    });
  }
  return out;
}

export default function BookingFlow() {
  const { trainerId } = useLocalSearchParams<{ trainerId: string }>();
  const router = useRouter();
  const { needsVerification, ensureVerified } = useVerificationGate();
  const [trainer, setTrainer] = useState<Trainer | null>(null);
  const [type_, setType] = useState<'online' | 'in_person'>('online');
  const days = nextDays(7);
  const [dayIdx, setDayIdx] = useState(0);
  const [hour, setHour] = useState<string>('09:00');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiGet<Trainer>(`/trainers/${trainerId}`).then(setTrainer).catch((e) => setError(e.message));
  }, [trainerId]);

  const submit = async () => {
    if (!ensureVerified() || submitting || sent) return;
    setSubmitting(true);
    try {
      const d = new Date(days[dayIdx].date);
      const [h, m] = hour.split(':').map(Number);
      d.setHours(h, m, 0, 0);
      await apiPost('/bookings', {
        trainer_id: trainerId,
        session_type: type_,
        scheduled_at: d.toISOString(),
        notes,
      });
      setSent(true);
    } catch (e: any) {
      Alert.alert('Booking failed', e.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!trainer) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}>
        {error ? <Pressable testID="booking-load-error-back" onPress={() => router.back()}><Text testID="booking-load-error" style={{ color: colors.error, padding: spacing.xl }}>{error} · Go back</Text></Pressable> : <ActivityIndicator color={colors.coral} />}
      </SafeAreaView>
    );
  }

  const rate = type_ === 'online' ? trainer.online_rate : trainer.in_person_rate;
  const missingVenue = type_ === 'in_person' && (!trainer.venue_name?.trim() || !trainer.venue_address?.trim());
  const cannotBook = !sent && (missingVenue || rate <= 0 || !trainer.available);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
        <View style={styles.header}>
          <Pressable testID="booking-back" onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Book Session</Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: spacing['2xl'], paddingBottom: 140 }}>
          <VerificationBanner scope="booking" />
          <Text style={styles.h2}>With {trainer.name}</Text>

          <Text style={styles.lbl}>Session Type</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              testID="booking-type-online"
              onPress={() => setType('online')}
              style={[styles.typeCard, type_ === 'online' && { borderColor: colors.blue, backgroundColor: '#E8FBFF' }]}
            >
              <Ionicons name="laptop" size={22} color={colors.blue} />
              <Text style={styles.typeTitle}>Online</Text>
              <Text style={styles.typePrice}>Rs. {trainer.online_rate.toLocaleString()}</Text>
            </Pressable>
            <Pressable
              testID="booking-type-inperson"
              onPress={() => setType('in_person')}
              style={[styles.typeCard, type_ === 'in_person' && { borderColor: colors.coral, backgroundColor: '#FFF0F4' }]}
            >
              <Ionicons name="barbell" size={22} color={colors.coral} />
              <Text style={styles.typeTitle}>In-Person</Text>
              <Text style={styles.typePrice}>Rs. {trainer.in_person_rate.toLocaleString()}</Text>
            </Pressable>
          </View>

          {type_ === 'in_person' && <TrainingVenueCard name={trainer.venue_name} address={trainer.venue_address} city={trainer.city} scope="booking" />}
          {!trainer.available && <Text testID="booking-trainer-unavailable" style={styles.notice}>This trainer is not accepting new bookings.</Text>}
          {rate <= 0 && <Text testID="booking-type-unavailable" style={styles.notice}>This session type is not offered.</Text>}
          <Text testID="unlimited-booking-badge" style={styles.accessNote}>Unlimited booking requests · no subscription required</Text>
          <Text style={styles.lbl}>Select Date</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((d, i) => (
              <Pressable
                key={i}
                testID={`booking-day-${i}`}
                onPress={() => setDayIdx(i)}
                style={[styles.dayChip, dayIdx === i && { backgroundColor: colors.text }]}
              >
                <Text style={[styles.dayLbl, dayIdx === i && { color: '#fff' }]}>{d.label}</Text>
                <Text style={[styles.dayNum, dayIdx === i && { color: '#fff' }]}>{d.day}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Text style={styles.lbl}>Select Time</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {HOURS.map((h) => (
              <Pressable
                key={h}
                testID={`booking-hour-${h}`}
                onPress={() => setHour(h)}
                style={[styles.hourChip, hour === h && { backgroundColor: colors.blue }]}
              >
                <Text style={[styles.hourText, hour === h && { color: '#fff' }]}>{h}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.lbl}>Notes for trainer (optional)</Text>
          <TextInput
            testID="booking-notes"
            value={notes}
            onChangeText={setNotes}
            placeholder="Goals, injuries, preferences…"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, { height: 100, textAlignVertical: 'top' }]}
          />
        </ScrollView>

        <View style={styles.footer}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '500' }}>TOTAL</Text>
            <Text style={{ fontWeight: '600', fontSize: 20 }}>Rs. {rate.toLocaleString()}</Text>
          </View>
          <Pressable
            testID="booking-submit"
            accessibilityRole="button"
            disabled={submitting || cannotBook}
            onPress={sent ? () => router.replace('/(tabs)/bookings') : submit}
            style={[styles.cta, sent && { backgroundColor: colors.limeDark }, (submitting || cannotBook) && { opacity: 0.45 }]}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : sent ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="checkmark-circle" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '600' }}>Request Sent · View</Text>
              </View>
            ) : (
              <Text style={{ color: '#fff', fontWeight: '600' }}>{cannotBook ? 'Not available yet' : needsVerification ? 'Verify to book' : 'Send Request'}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.xl },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.h3, color: colors.text },
  h2: { ...type.h2, color: colors.text, marginBottom: 8 },
  lbl: { ...type.overline, color: colors.textMuted, marginTop: spacing.xl, marginBottom: spacing.sm },
  typeCard: { flex: 1, backgroundColor: colors.bgSoft, borderWidth: 2, borderColor: 'transparent', borderRadius: radius.xl, padding: spacing.lg, gap: 6 },
  typeTitle: { fontWeight: '600', fontSize: 16, color: colors.text },
  typePrice: { color: colors.textMuted, fontWeight: '500', fontSize: 13 },
  dayChip: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: radius.lg, backgroundColor: colors.bgSoft, alignItems: 'center', minWidth: 58 },
  dayLbl: { fontSize: 11, fontWeight: '600', color: colors.textMuted, letterSpacing: 1 },
  dayNum: { fontSize: 20, fontWeight: '600', color: colors.text, marginTop: 2 },
  hourChip: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.bgSoft },
  hourText: { fontWeight: '500', color: colors.text },
  input: { backgroundColor: colors.bgSoft, padding: 14, borderRadius: radius.lg, fontSize: 15, color: colors.text },
  footer: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.xl,
    backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.border,
  },
  cta: { backgroundColor: colors.coral, paddingHorizontal: 24, paddingVertical: 16, borderRadius: 999, ...shadow.coral },
  notice: { ...type.body, color: colors.warning, marginTop: spacing.md }, accessNote: { ...type.small, color: colors.textMuted, marginTop: spacing.lg },
});
