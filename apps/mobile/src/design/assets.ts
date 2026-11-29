import type { ImageSourcePropType } from 'react-native';

export const assetCategories = ['brand', 'backgrounds', 'tables', 'cards', 'chips', 'avatars', 'icons', 'effects'] as const;
export type AssetCategory = typeof assetCategories[number];
export interface DesignAsset { source: ImageSourcePropType; aspectRatio: number; resizeMode: 'contain' | 'cover'; }
// Intentionally empty: reference boards are not production sprites or replacement table assets.
// Add static require('../../assets/tables/portrait.png') here when approved assets arrive.
export const assets: Record<AssetCategory, Record<string, DesignAsset>> = {
  brand: {}, backgrounds: {}, tables: {}, cards: {}, chips: {}, avatars: {}, icons: {}, effects: {},
};
