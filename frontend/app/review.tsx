import { useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { appAlert as Alert } from '../src/confirm';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiPost } from '../src/api';
import { colors, radius, shadow, spacing, type } from '../src/theme';

export default function ReviewScreen() {
  const { booking, trainer } = useLocalSearchParams<{ booking: string; trainer: string }>();
  const router = useRouter();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      await apiPost('/reviews', { trainer_id: trainer, booking_id: booking, rating, comment });
      Alert.alert('Thanks!', 'Review submitted.', [{ text: 'Done', onPress: () => router.back() }]);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Leave a review</Text>
        </View>
        <View style={{ padding: spacing['2xl'] }}>
          <Text style={styles.h1}>How was your session?</Text>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} testID={`star-${n}`} onPress={() => setRating(n)}>
                <Ionicons name="star" size={36} color={n <= rating ? colors.purple : colors.border} />
              </Pressable>
            ))}
          </View>
          <Text style={styles.lbl}>Comment</Text>
          <TextInput
            testID="review-comment"
            value={comment}
            onChangeText={setComment}
            placeholder="What worked? What didn't?"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, { height: 140, textAlignVertical: 'top' }]}
          />
          <Pressable testID="review-submit" disabled={loading} onPress={submit} style={[styles.cta, loading && { opacity: 0.7 }]}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '600' }}>Submit Review</Text>}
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
  h1: { ...type.h2, color: colors.text, marginBottom: spacing.xl, textAlign: 'center' },
  stars: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  lbl: { ...type.overline, color: colors.textMuted, marginTop: spacing['2xl'], marginBottom: 8 },
  input: { backgroundColor: colors.bgSoft, borderRadius: radius.lg, padding: 16, color: colors.text, fontSize: 15 },
  cta: { backgroundColor: colors.coral, paddingVertical: 18, borderRadius: 999, alignItems: 'center', marginTop: spacing['2xl'], ...shadow.coral },
});
