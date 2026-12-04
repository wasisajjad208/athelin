import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, Image, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiGet, Thread } from '../../src/api';
import { colors, radius, spacing, type } from '../../src/theme';
import { VerificationBanner } from '../../src/components/VerificationBanner';

export default function Messages() {
  const router = useRouter();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await apiGet<Thread[]>('/threads');
      setThreads(r);
      setError('');
    } catch (e: any) { setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>Inbox</Text>
      </View>
      <VerificationBanner scope="inbox" />
      {!!error && <Pressable testID="inbox-retry" onPress={load} style={styles.retry}><Text testID="inbox-error" style={styles.error}>{error} · Tap to retry</Text></Pressable>}
      {loading ? (
        <ActivityIndicator color={colors.coral} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(t) => t.thread_id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />
          }
          contentContainerStyle={{ padding: spacing['2xl'], gap: 8, paddingBottom: 100 }}
          renderItem={({ item }) => (
            <Pressable
              testID={`thread-${item.other_user_id}`}
              onPress={() => router.push(`/chat/${item.other_user_id}`)}
              style={styles.row}
            >
              <Image
                source={{ uri: item.other_user_avatar || 'https://via.placeholder.com/100' }}
                style={styles.avatar}
              />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.name}>{item.other_user_name}</Text>
                  {item.contact_unlocked && <Ionicons name="lock-open" size={14} color={colors.limeDark} />}
                </View>
                <Text style={styles.snippet} numberOfLines={1}>{item.last_message || 'Start the conversation'}</Text>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={{ textAlign: 'center', color: colors.textMuted, padding: 40 }}>
              No conversations yet
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing['2xl'] },
  title: { ...type.h2, color: colors.text },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderRadius: radius.xl, padding: spacing.lg, borderWidth: 1, borderColor: colors.border,
  },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.bgMuted },
  name: { fontWeight: '600', color: colors.text, fontSize: 16 },
  snippet: { color: colors.textMuted, marginTop: 2, fontSize: 13 },
  retry: { minHeight: 44, padding: spacing.md }, error: { ...type.body, color: colors.error },
});
