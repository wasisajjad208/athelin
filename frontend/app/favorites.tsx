import { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, Pressable, Image, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Swipeable } from 'react-native-gesture-handler';
import { apiDelete, apiGet, Trainer } from '../src/api';
import { colors, shadow, spacing, type } from '../src/theme';
import { confirm, notify } from '../src/confirm';

function FavoriteRow({ item, onRemove, removing }: { item: Trainer; onRemove: (t: Trainer) => void; removing: boolean }) {
  const router = useRouter();
  const swipeRef = useRef<Swipeable | null>(null);

  const renderRight = (_p: Animated.AnimatedInterpolation<number>, dragX: Animated.AnimatedInterpolation<number>) => {
    const trans = dragX.interpolate({ inputRange: [-100, 0], outputRange: [0, 40], extrapolate: 'clamp' });
    return (
      <Pressable
        testID={`fav-swipe-remove-${item.user_id}`}
        disabled={removing}
        onPress={() => { onRemove(item); swipeRef.current?.close(); }}
        style={styles.rightAction}
      >
        <Animated.View style={{ transform: [{ translateX: trans }], alignItems: 'center', gap: 4 }}>
          <Ionicons name="heart-dislike" size={22} color="#fff" />
          <Text style={styles.rightActionText}>Remove</Text>
        </Animated.View>
      </Pressable>
    );
  };

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={renderRight}
      overshootRight={false}
      friction={2}
      rightThreshold={40}
    >
      <View style={styles.row} testID={`fav-card-${item.user_id}`}>
        <Pressable
          testID={`fav-profile-${item.user_id}`}
          style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center' }}
          onPress={() => router.push(`/trainer/${item.user_id}`)}
        >
          <Image
            source={{ uri: item.avatar_url || 'https://via.placeholder.com/120' }}
            style={styles.avatar}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.meta}>
              {item.city} · Rs. {Math.min(item.online_rate || 999999, item.in_person_rate || 999999).toLocaleString()}/session
            </Text>
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={12} color={colors.purple} />
              <Text style={styles.meta}>{item.rating.toFixed(1)} ({item.reviews_count})</Text>
            </View>
          </View>
        </Pressable>
        <Pressable
          testID={`fav-remove-${item.user_id}`}
          disabled={removing}
          accessibilityLabel={`Remove ${item.name} from favorites`}
          onPress={() => onRemove(item)}
          hitSlop={12}
          style={styles.trashBtn}
        >
          {removing ? <ActivityIndicator color={colors.coral} /> : <Ionicons name="close" size={20} color={colors.textMuted} />}
        </Pressable>
      </View>
    </Swipeable>
  );
}

export default function Favorites() {
  const router = useRouter();
  const [list, setList] = useState<Trainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<string | null>(null);
  const removalLock = useRef(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const r = await apiGet<Trainer[]>('/favorites');
      setList(r);
    } catch (e: any) {
      setError(e.message);
    } finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doRemove = async (trainer: Trainer) => {
    setRemoving(trainer.user_id);
    try {
      await apiDelete(`/favorites/${trainer.user_id}`);
      setList((prev) => prev.filter((t) => t.user_id !== trainer.user_id));
    } catch (e: any) { notify('Could not remove favorite', e.message); }
    finally { setRemoving(null); }
  };

  const askRemove = async (trainer: Trainer) => {
    if (removalLock.current) return;
    removalLock.current = true;
    const ok = await confirm('Remove favorite?', `Unfavorite ${trainer.name}?`, {
      confirmText: 'Remove',
      destructive: true,
    });
    if (ok) await doRemove(trainer);
    removalLock.current = false;
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Pressable testID="favorites-back" onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <View>
          <Text style={styles.title}>Favorites</Text>
          {list.length > 0 && <Text style={styles.hint}>Tap × or swipe left to remove</Text>}
        </View>
      </View>
      {!!error && <Pressable testID="favorites-retry" onPress={load} style={styles.error}><Text testID="favorites-error" style={styles.errorText}>{error} · Tap to retry</Text></Pressable>}
      {loading ? (
        <ActivityIndicator color={colors.coral} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(t) => t.user_id}
          contentContainerStyle={{ padding: spacing['2xl'], gap: 10 }}
          renderItem={({ item }) => <FavoriteRow item={item} onRemove={askRemove} removing={removing === item.user_id} />}
          ListEmptyComponent={
            <Text testID="favorites-empty" style={styles.empty}>No favorites yet. Tap the heart on a trainer&apos;s profile to save them here.</Text>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.xl },
  backBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.h2, color: colors.text },
  hint: { ...type.small, color: colors.textMuted, marginTop: 2 },
  row: { flexDirection: 'row', gap: 8, padding: spacing.md, alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, ...shadow.soft },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.bgMuted },
  name: { ...type.h3, color: colors.text },
  meta: { ...type.small, color: colors.textMuted },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  trashBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  error: { padding: spacing.lg, minHeight: 44 },
  errorText: { ...type.body, color: colors.error },
  rightAction: { width: 100, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
  rightActionText: { color: '#fff', fontFamily: 'Montserrat_600SemiBold', fontSize: 12 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: 40, ...type.body },
});
