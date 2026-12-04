import { View, Text, StyleSheet, Pressable, Image, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors, radius, shadow, spacing, type } from '../theme';
import { Trainer } from '../api';
import { startingRate } from '../pricing';
import { useAuth } from '../auth';

export function TrainerCard({ trainer, wide }: { trainer: Trainer; wide?: boolean }) {
  const router = useRouter();
  const price = startingRate(trainer);
  const { user } = useAuth();
  const own = user?.user_id === trainer.user_id;
  return (
    <Pressable
      testID={`trainer-card-${trainer.user_id}`}
      onPress={() => router.push(`/trainer/${trainer.user_id}`)}
      style={[styles.card, wide ? styles.cardWide : styles.cardList]}
    >
      <Image
        source={{ uri: trainer.avatar_url || 'https://via.placeholder.com/300' }}
        style={wide ? styles.imgWide : styles.imgList}
      />
      <View style={{ flex: 1, padding: spacing.md }}>
        {own && <Text testID={`trainer-own-${trainer.user_id}`} style={styles.own}>YOUR PROFILE</Text>}
        <Text numberOfLines={1} style={styles.name}>{trainer.name}</Text>
        <Text numberOfLines={1} style={styles.city}>
          <Ionicons name="location-sharp" size={11} color={colors.textMuted} /> {trainer.city}
        </Text>
        <View style={styles.metaRow}>
          <Ionicons name="star" size={13} color={colors.purple} />
          <Text style={styles.meta}>
            {trainer.rating.toFixed(1)} · {trainer.reviews_count} reviews
          </Text>
        </View>
        <Text testID={`trainer-price-${trainer.user_id}`} style={styles.price}>
          {price === null ? 'Rates not set' : `PKR ${price.toLocaleString()}`}
          {price !== null && <Text style={styles.priceSub}> /session</Text>}
        </Text>
      </View>
    </Pressable>
  );
}

export function TrainerList({ trainers }: { trainers: Trainer[] }) {
  return (
    <FlatList
      data={trainers}
      keyExtractor={(t) => t.user_id}
      contentContainerStyle={{ gap: 12, padding: spacing['2xl'] }}
      renderItem={({ item }) => <TrainerCard trainer={item} />}
      ListEmptyComponent={<Text style={{ textAlign: 'center', color: colors.textMuted, padding: 32 }}>No trainers found</Text>}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: radius['2xl'],
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadow.soft,
  },
  cardWide: { width: 240, marginRight: 12 },
  cardList: { flexDirection: 'row', alignItems: 'stretch' },
  imgWide: { width: '100%', height: 200, backgroundColor: colors.bgMuted },
  imgList: { width: 110, height: 110, backgroundColor: colors.bgMuted },
  proBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: '#F4FFC2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 4,
  },
  proText: { fontSize: 10, fontWeight: '900', color: colors.limeDark, letterSpacing: 1 },
  name: { ...type.h3, color: colors.text, marginTop: 2 },
  city: { ...type.small, color: colors.textMuted, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  meta: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  price: { fontSize: 15, fontWeight: '900', color: colors.text, marginTop: 6 },
  priceSub: { fontWeight: '600', color: colors.textMuted, fontSize: 12 },
  own: { ...type.overline, letterSpacing: 0.7, color: colors.coral, marginBottom: 4 },
});
