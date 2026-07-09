import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { getTaxonDisplayName } from "../lib/taxa";
import { Taxon } from "../types/database";
import { colors } from "../screens/styles";

type Props = {
  size?: "large" | "small";
  taxon:
    | Pick<
        Taxon,
        | "common_name"
        | "common_name_en"
        | "common_name_es"
        | "image_url"
        | "taxon_id"
      >
    | null;
  taxonId?: string | number | null;
};

export function TaxonImage({ size = "small", taxon, taxonId }: Props) {
  const [hasLoadError, setHasLoadError] = useState(false);
  const imageUrl = taxon?.image_url?.trim();

  if (imageUrl && !hasLoadError) {
    return (
      <Image
        accessibilityLabel={getTaxonDisplayName(taxon, taxonId)}
        onError={() => setHasLoadError(true)}
        source={{ uri: imageUrl }}
        style={[
          styles.image,
          size === "large" ? styles.largeImage : styles.smallImage
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        size === "large" ? styles.largeImage : styles.smallImage
      ]}
    >
      <Text style={size === "large" ? styles.largeInitial : styles.smallInitial}>
        {getFallbackInitial(taxon, taxonId)}
      </Text>
    </View>
  );
}

function getFallbackInitial(
  taxon:
    | Pick<
        Taxon,
        "common_name" | "common_name_en" | "common_name_es" | "taxon_id"
      >
    | null,
  taxonId?: string | number | null
) {
  return getTaxonDisplayName(taxon, taxonId).slice(0, 1).toUpperCase();
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: "center",
    backgroundColor: "#EEE9DF",
    borderColor: colors.border,
    borderWidth: 1,
    justifyContent: "center",
    overflow: "hidden"
  },
  image: {
    backgroundColor: "#EEE9DF",
    borderColor: colors.border,
    borderWidth: 1
  },
  largeImage: {
    borderRadius: 8,
    height: 190,
    width: "100%"
  },
  largeInitial: {
    color: colors.text,
    fontSize: 34,
    fontWeight: "700"
  },
  smallImage: {
    borderRadius: 8,
    height: 64,
    width: 64
  },
  smallInitial: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700"
  }
});
