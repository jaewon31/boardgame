import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BRAND_NAME } from '../brand';
import { assets } from '../design/assets';
import { outsideGame } from '../design/outsideGame';

/** Approved high-resolution A2 raster exports. Never tint, stretch or crop. */
export function BrandLogo({ variant = 'account' }: { variant?: 'header' | 'account' | 'profile' | 'splash' }) {
  const { width } = useWindowDimensions();
  const header = variant === 'header';
  const asset = variant === 'splash' ? assets.brand.splash : header ? assets.brand.header : assets.brand.horizontal;
  const imageWidth = header ? Math.min(190, Math.max(80, width - 190)) : Math.min(variant === 'profile' ? 190 : 240, Math.max(80, width - 48));
  const height = variant === 'splash' ? imageWidth / asset.aspectRatio : header ? 40 : variant === 'profile' ? 44 : 56;
  return <Image testID="brand-logo" accessibilityLabel={BRAND_NAME} accessible source={asset.source} resizeMode={asset.resizeMode}
    style={{ width: imageWidth, height, maxWidth: '100%', flexShrink: 1 }} />;
}

export function BrandLoading() {
  return <View testID="brand-loading" style={styles.loading}><BrandLogo variant="splash" /></View>;
}
const styles = StyleSheet.create({ loading: { flex: 1, backgroundColor: outsideGame.background, justifyContent: 'center', alignItems: 'center' } });
