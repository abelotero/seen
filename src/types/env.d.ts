declare const process: {
  env: {
    EXPO_PUBLIC_SUPABASE_URL?: string;
    EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
    EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN?: string;
    RNMAPBOX_MAPS_DOWNLOAD_TOKEN?: string;
    [key: string]: string | undefined;
  };
};
