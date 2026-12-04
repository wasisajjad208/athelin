import { Platform, useWindowDimensions } from 'react-native';

export function useResponsiveLayout() {
  const { width } = useWindowDimensions();
  const sidebar = Platform.OS === 'web' && width >= 1000;
  const contentWidth = Math.min(width - (sidebar ? 220 : 0), 1160);
  const columns = contentWidth >= 1050 ? 3 : contentWidth >= 700 ? 2 : 1;
  return { sidebar, contentWidth, columns, cardWidth: (contentWidth - 48 - (columns - 1) * 16) / columns };
}