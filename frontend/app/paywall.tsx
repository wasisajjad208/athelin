import { Redirect } from 'expo-router';

// Existing deep links remain safe; paid subscriptions are not currently offered.
export default function RetiredSubscriptionScreen() {
  return <Redirect href="/(tabs)/profile" />;
}