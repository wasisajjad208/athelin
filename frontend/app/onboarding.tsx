import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { appAlert as Alert } from '../src/confirm';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ApiError, apiGet, apiPut, Trainer } from '../src/api';
import { useAuth } from '../src/auth';
import { colors, radius, spacing, type, shadow } from '../src/theme';

const SPECIALIZATIONS = [
  'Fat Loss', 'Muscle Gain', 'Strength', 'Bodybuilding', 'HIIT',
  'Yoga', 'Pilates', 'CrossFit', 'Boxing', 'Rehab', 'Calisthenics', 'Nutrition',
  'Football', 'Cricket', 'Basketball', 'Tennis', 'Swimming', 'Running', 'Cycling', 'MMA',
];

const CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad'];

export default function Onboarding() {
  const router = useRouter();
  const { refresh, user } = useAuth();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);

  const [city, setCity] = useState('Karachi');
  const [specs, setSpecs] = useState<string[]>([]);
  const [years, setYears] = useState('');
  const [gym, setGym] = useState('');
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [initializing, setInitializing] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [bio, setBio] = useState('');
  const [certs, setCerts] = useState('');
  const [online, setOnline] = useState('');
  const [inperson, setInperson] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let mounted = true;
    apiGet<Trainer>('/trainers/me/profile').then((trainer) => {
      if (!mounted) return;
      setCity(trainer.city); setSpecs(trainer.specializations); setYears(String(trainer.years_experience));
      setGym(trainer.gym_affiliation ?? ''); setVenueName(trainer.venue_name ?? ''); setVenueAddress(trainer.venue_address ?? '');
      setBio(trainer.bio); setCerts(trainer.certifications.join(', ')); setOnline(String(trainer.online_rate)); setInperson(String(trainer.in_person_rate));
      setPhone(trainer.contact?.phone ?? ''); setWhatsapp(trainer.contact?.whatsapp ?? ''); setAvailable(trainer.available);
    }).catch((error) => { if (mounted && (!(error instanceof ApiError) || error.status !== 404)) setLoadError(error.message); })
      .finally(() => { if (mounted) setInitializing(false); });
    return () => { mounted = false; };
  }, []);

  const toggleSpec = (s: string) =>
    setSpecs((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const next = () => { setFormError(''); setStep((s) => Math.min(s + 1, 4)); };
  const back = () => setStep((s) => Math.max(s - 1, 0));

  const finish = async () => {
    if (loading || initializing || loadError) return;
    if (Number(inperson) > 0 && (!venueName.trim() || !venueAddress.trim())) {
      setFormError('Add your training venue and full address before offering in-person sessions.'); setStep(0); return;
    }
    if ([online, inperson, years].some((value) => value.trim() && !/^\d+$/.test(value.trim()))) { setFormError('Rates and years of experience must be zero or positive whole numbers.'); return; }
    setLoading(true);
    try {
      await apiPut('/trainers/me', {
        city,
        country: 'Pakistan',
        specializations: specs,
        years_experience: parseInt(years || '0', 10),
        gym_affiliation: gym || null,
        venue_name: venueName.trim(),
        venue_address: venueAddress.trim(),
        bio,
        certifications: certs.split(',').map((c) => c.trim()).filter(Boolean),
        online_rate: parseInt(online || '0', 10),
        in_person_rate: parseInt(inperson || '0', 10),
        phone: phone || null,
        whatsapp: whatsapp || phone || null,
        available,
      });
      await refresh();
      router.replace('/dashboard');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  };

  const progress = ((step + 1) / 5) * 100;

  if (initializing) return <SafeAreaView style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator testID="onboarding-loading" color={colors.coral} /></SafeAreaView>;
  if (loadError || user?.role !== 'trainer') return <SafeAreaView style={{ flex: 1, padding: spacing['2xl'], justifyContent: 'center', backgroundColor: colors.bg }}><Text testID="onboarding-load-error" style={{ color: colors.error }}>{loadError || 'Only trainer accounts can edit a training profile.'}</Text><Pressable testID="onboarding-error-back" onPress={() => router.back()} style={styles.cta}><Text style={styles.ctaText}>Go back</Text></Pressable></SafeAreaView>;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
        <View style={styles.header}>
          <Pressable testID="onboarding-back" onPress={step === 0 ? () => router.back() : back} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.stepLbl}>STEP {step + 1} OF 5</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressBar, { width: `${progress}%` }]} />
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {!!formError && <Text testID="onboarding-error" style={styles.error}>{formError}</Text>}
          {step === 0 && (
            <>
              <Text style={styles.h1}>Where do you train?</Text>
              <Text style={styles.label}>City</Text>
              <View style={styles.chipRow}>
                {CITIES.map((c) => (
                  <Pressable
                    key={c}
                    testID={`city-${c}`}
                    onPress={() => setCity(c)}
                    style={[styles.chip, city === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, city === c && { color: '#fff' }]}>{c}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.helper}>Country: Pakistan (default)</Text>
              <Text style={styles.label}>Training venue</Text>
              <TextInput testID="step-venue-name" accessibilityLabel="Training venue name" value={venueName} onChangeText={setVenueName} placeholder="Gym, studio, or sports ground name" placeholderTextColor={colors.textMuted} style={styles.input} />
              <Text style={styles.label}>Full training address</Text>
              <TextInput testID="step-venue-address" accessibilityLabel="Full training address" value={venueAddress} onChangeText={setVenueAddress} multiline placeholder="Building, street, area, and useful directions" placeholderTextColor={colors.textMuted} style={[styles.input, { minHeight: 100, textAlignVertical: 'top' }]} />
              <Text testID="venue-visibility-notice" style={styles.helper}>Required for in-person training. This venue and address are public and shown before clients book. Leave blank if you only train online.</Text>
            </>
          )}

          {step === 1 && (
            <>
              <Text style={styles.h1}>What do you coach?</Text>
              <Text style={styles.label}>Specializations (multi-select)</Text>
              <View style={styles.chipRow}>
                {SPECIALIZATIONS.map((s) => {
                  const on = specs.includes(s);
                  return (
                    <Pressable
                      key={s}
                      testID={`spec-${s}`}
                      onPress={() => toggleSpec(s)}
                      style={[styles.chip, on && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, on && { color: '#fff' }]}>{s}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.label}>Years of Experience</Text>
              <TextInput
                testID="step-years"
                value={years}
                onChangeText={setYears}
                keyboardType="number-pad"
                placeholder="e.g. 5"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.label}>Gym Affiliation (optional)</Text>
              <TextInput
                testID="step-gym"
                value={gym}
                onChangeText={setGym}
                placeholder="e.g. Shapes DHA"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          )}

          {step === 2 && (
            <>
              <Text style={styles.h1}>Credentials</Text>
              <Text style={styles.label}>Certifications (comma-separated)</Text>
              <TextInput
                testID="step-certs"
                value={certs}
                onChangeText={setCerts}
                placeholder="NASM-CPT, Precision Nutrition L1"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.label}>Short Bio</Text>
              <TextInput
                testID="step-bio"
                value={bio}
                onChangeText={setBio}
                placeholder="Tell clients who you are and who you help."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[styles.input, { height: 120, textAlignVertical: 'top' }]}
              />
            </>
          )}

          {step === 3 && (
            <>
              <Text style={styles.h1}>Set your rates</Text>
              <Text style={styles.helper}>All prices in PKR per session</Text>
              <Text style={styles.label}>Online Session Rate</Text>
              <TextInput
                testID="step-online-rate"
                value={online}
                onChangeText={setOnline}
                keyboardType="number-pad"
                placeholder="2000"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Text style={styles.label}>In-Person Session Rate</Text>
              <TextInput
                testID="step-inperson-rate"
                value={inperson}
                onChangeText={setInperson}
                keyboardType="number-pad"
                placeholder="4000"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </>
          )}

          {step === 4 && (
            <>
              <Text style={styles.h1}>Availability & contact</Text>
              <Pressable
                onPress={() => setAvailable((a) => !a)}
                testID="availability-toggle"
                style={[styles.toggle, available && { backgroundColor: '#E8FFAE', borderColor: colors.lime }]}
              >
                <View style={[styles.dot, { backgroundColor: available ? colors.limeDark : colors.textMuted }]} />
                <Text style={styles.toggleText}>
                  {available ? 'Available for new clients' : 'Not accepting new clients'}
                </Text>
              </Pressable>
              <Text style={styles.helper}>Contact details stay private until the booking is paid and confirmed. Adding a phone number does not verify it.</Text>
              <Text style={styles.label}>Phone (gated)</Text>
              <TextInput
                testID="step-phone"
                value={phone}
                onChangeText={setPhone}
                placeholder="+923001234567"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
              <Text style={styles.label}>WhatsApp (gated)</Text>
              <TextInput
                testID="step-whatsapp"
                value={whatsapp}
                onChangeText={setWhatsapp}
                placeholder="+923001234567"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            testID="onboarding-next"
            disabled={loading}
            onPress={step === 4 ? finish : next}
            style={({ pressed }) => [styles.cta, pressed && { transform: [{ scale: 0.97 }] }, loading && { opacity: 0.7 }]}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.ctaText}>{step === 4 ? 'Finish' : 'Next'}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLbl: { ...type.overline, color: colors.textMuted },
  progressTrack: { height: 6, backgroundColor: colors.bgSoft, marginHorizontal: spacing['2xl'], borderRadius: 999 },
  progressBar: { height: 6, backgroundColor: colors.lime, borderRadius: 999 },
  body: { padding: spacing['2xl'], paddingTop: spacing.xl },
  h1: { ...type.h1, color: colors.text, marginBottom: spacing.lg },
  label: { ...type.overline, color: colors.textMuted, marginTop: spacing.lg, marginBottom: spacing.xs },
  helper: { ...type.small, color: colors.textMuted, marginTop: 4 },
  error: { ...type.body, color: colors.error, marginBottom: spacing.md },
  input: {
    backgroundColor: colors.bgSoft,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: 16,
    fontSize: 16,
    color: colors.text,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.bgSoft,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipActive: { backgroundColor: colors.blue, borderColor: colors.blue },
  chipText: { color: colors.text, fontWeight: '500', fontSize: 13 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.lg,
    backgroundColor: colors.bgSoft,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: radius.xl,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  toggleText: { fontWeight: '500', color: colors.text },
  footer: { padding: spacing['2xl'], backgroundColor: colors.bg },
  cta: {
    backgroundColor: colors.coral,
    borderRadius: radius.full,
    paddingVertical: 18,
    alignItems: 'center',
    ...shadow.coral,
  },
  ctaText: { color: '#fff', fontWeight: '600', fontSize: 16 },
});
