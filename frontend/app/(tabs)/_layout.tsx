import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform, StyleSheet } from 'react-native';
import { colors } from '../../src/theme';
import { useResponsiveLayout } from '../../src/useResponsiveLayout';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { sidebar } = useResponsiveLayout();
  // Samsung Z Flip 6 and other Android devices with gesture nav need extra clearance
  const extraBottom = Platform.OS === 'android' ? Math.max(insets.bottom, 16) : insets.bottom;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: sidebar ? colors.lime : colors.coral,
        tabBarActiveBackgroundColor: sidebar ? colors.text : undefined,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarPosition: sidebar ? 'left' : 'bottom',
        tabBarLabelPosition: sidebar ? 'beside-icon' : 'below-icon',
        tabBarStyle: sidebar ? styles.sidebar : {
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
          height: 64 + extraBottom,
          paddingTop: 8,
          paddingBottom: extraBottom + 6,
        },
        tabBarLabelStyle: sidebar ? styles.sidebarLabel : { fontSize: 10, fontWeight: '500', marginTop: 2 },
        tabBarItemStyle: sidebar ? styles.sidebarItem : { paddingHorizontal: 2 },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Discover',
          tabBarButtonTestID: 'nav-discover',
          tabBarIcon: ({ color, size }) => <Ionicons name="flash" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarButtonTestID: 'nav-community',
          tabBarIcon: ({ color, size }) => <Ionicons name="people-circle" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Bookings',
          tabBarButtonTestID: 'nav-bookings',
          tabBarIcon: ({ color, size }) => <Ionicons name="calendar" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Inbox',
          tabBarButtonTestID: 'nav-inbox',
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarButtonTestID: 'nav-profile',
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          href: null,
          title: 'Search',
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  sidebar: { width: 220, minWidth: 220, maxWidth: 220, backgroundColor: colors.bgSoft, borderRightWidth: 1, borderRightColor: colors.border, paddingTop: 36, paddingHorizontal: 12 },
  sidebarLabel: { fontFamily: 'Montserrat_600SemiBold', fontSize: 14, marginLeft: 8 },
  sidebarItem: { minHeight: 56, marginBottom: 8, justifyContent: 'center' },
});
