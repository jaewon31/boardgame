// Browser fixtures bundle fonts as data URLs, so the Expo asset registry is never consulted.
export const Asset = { fromModule: () => { throw new Error('expo-asset is not available in the design fixture'); } };
