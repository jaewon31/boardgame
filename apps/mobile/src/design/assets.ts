import type { ImageSourcePropType } from 'react-native';

export const assetCategories = ['brand', 'backgrounds', 'tables', 'cards', 'chips', 'avatars', 'icons', 'effects'] as const;
export type AssetCategory = typeof assetCategories[number];
export interface DesignAsset { source: ImageSourcePropType; aspectRatio: number; resizeMode: 'contain' | 'cover'; }
// Reference boards are never production sprites. Only approved, separately supplied artwork is registered here.
export const assets: Record<AssetCategory, Record<string, DesignAsset>> = {
  brand: {}, backgrounds: {},
  tables: {
    // docs/design/references/table-mate-table.png (941×1672; 6-3-1 chairless version) re-encoded as JPEG q86; pixels/aspect unchanged.
    holdemPortrait: { source: require('../../assets/tables/holdem-portrait.jpg'), aspectRatio: 941 / 1672, resizeMode: 'contain' },
  },
  cards: {}, chips: {}, avatars: {}, icons: {}, effects: {},
};
