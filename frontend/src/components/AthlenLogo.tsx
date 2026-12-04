import React from 'react';
import { View, Image, StyleSheet } from 'react-native';

const LOGO_URL =
  'https://customer-assets.emergentagent.com/job_trainer-connect-87/artifacts/bws5vcou_logo.png';

type Props = {
  size?: number;
};

/**
 * Athlen brand mark — official rotated-ATHLEN triangle.
 * The PNG's background is pure white; on a white page it appears frameless.
 */
export function AthlenLogo({ size = 160 }: Props) {
  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <Image
        source={{ uri: LOGO_URL }}
        style={{ width: size, height: size }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
});
