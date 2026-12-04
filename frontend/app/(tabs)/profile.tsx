import { View, Text, StyleSheet, Pressable, ScrollView, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/auth';
import { colors, radius, spacing, type } from '../../src/theme';
import { VerificationBanner } from '../../src/components/VerificationBanner';

export default function Profile() {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const logout = async () => {
    await signOut();
    router.replace('/welcome');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing['2xl'], paddingBottom: 120 }}>
        <Text style={styles.title}>My Profile</Text>
        <View style={styles.profileCard}>
          <Image
            source={{ uri: user?.avatar_url || 'https://via.placeholder.com/200' }}
            style={styles.avatar}
          />
          <Text style={styles.name}>{user?.name}</Text>
          <Text style={styles.email}>{user?.email}</Text>
          <Text testID="profile-email-status" style={[styles.email, { color: user?.email_verified ? colors.limeDark : colors.warning }]}>{user?.email_verified ? 'Email verified' : 'Email not verified'}</Text>
          <Text testID="profile-verification-status" style={styles.verificationStatus}>{user?.profile_verified ? 'Email and phone verified' : 'Phone verification is not enabled yet'}</Text>
          <View style={[styles.badge, { backgroundColor: user?.role === 'trainer' ? '#E8FBFF' : '#FFF0F4' }]}>
            <Text style={[styles.badgeText, { color: user?.role === 'trainer' ? colors.blue : colors.coral }]}>
              {user?.role?.toUpperCase()}
            </Text>
          </View>
        </View>
        <VerificationBanner scope="profile" />

        <View style={styles.section}>
          <Pressable testID="profile-favorites" onPress={() => router.push('/favorites')} style={styles.item}>
            <Ionicons name="heart-outline" size={22} color={colors.text} />
            <Text style={styles.itemText}>My Favorites</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable testID="profile-monthly" onPress={() => router.push('/monthly')} style={styles.item}>
            <Ionicons name="calendar-outline" size={22} color={colors.purple} />
            <Text style={styles.itemText}>Monthly Packages</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable testID="profile-rules" onPress={() => router.push('/rules')} style={styles.item}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.text} />
            <Text style={styles.itemText}>Rules & Code of Conduct</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
          {user?.role === 'trainer' && (
            <Pressable testID="profile-dashboard" onPress={() => router.push('/dashboard')} style={styles.item}>
              <Ionicons name="stats-chart-outline" size={22} color={colors.text} />
              <Text style={styles.itemText}>Trainer Dashboard</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          )}
          {user?.role === 'trainer' && (
            <Pressable testID="profile-edit-trainer" onPress={() => router.push('/onboarding')} style={styles.item}>
              <Ionicons name="create-outline" size={22} color={colors.text} />
              <Text style={styles.itemText}>Edit Trainer Profile</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>

        {!!user?.rules_accepted_at && !user.rules_acceptance_required && <View testID="profile-rules-accepted" style={styles.accepted}><Ionicons name="checkmark-circle-outline" size={20} color={colors.limeDark} /><View style={{ flex: 1 }}><Text style={styles.acceptedTitle}>Community rules accepted</Text><Text style={styles.email}>{new Date(user.rules_accepted_at).toLocaleDateString()} · Version {user.accepted_rules_version}</Text></View></View>}
        <Text testID="standard-unlimited-access" style={styles.verificationStatus}>Standard access · unlimited booking requests</Text>
        <Pressable testID="profile-logout" onPress={logout} style={styles.logout}>
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={{ color: colors.error, fontWeight: '600', marginLeft: 8 }}>Log out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  title: { ...type.h2, color: colors.text, marginBottom: spacing.xl },
  profileCard: {
    backgroundColor: '#fff',
    borderRadius: radius['3xl'],
    padding: spacing['2xl'],
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.bgMuted, marginBottom: 12 },
  name: { ...type.h3, color: colors.text },
  email: { ...type.small, color: colors.textMuted, marginTop: 4 },
  verificationStatus: { ...type.small, color: colors.textMuted, marginTop: spacing.md, textAlign: 'center' },
  accepted: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.bgSoft, marginTop: spacing['2xl'], alignItems: 'center' },
  acceptedTitle: { ...type.body, color: colors.text },
  badge: { marginTop: 12, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '600', letterSpacing: 1.5 },
  section: { marginTop: spacing['2xl'], gap: 8 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: '#fff', padding: spacing.lg, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border,
  },
  itemText: { flex: 1, color: colors.text, fontWeight: '500', fontSize: 15 },
  miniBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  logout: {
    marginTop: spacing['3xl'],
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 16, backgroundColor: '#FFE5E5', borderRadius: 999,
  },
});
