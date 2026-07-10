import { supabase } from "./supabase";
import { Taxon } from "../types/database";

export const taxonBaseSelect =
  "taxon_id, common_name, common_name_es, common_name_en, scientific_name, seen_category_es, subcategory_es, difficulty_label_es, seen_score, image_url, category";

export function getTaxonFromRelation<T>(taxa: T | T[] | null | undefined) {
  return Array.isArray(taxa) ? taxa[0] ?? null : taxa ?? null;
}

export function getTaxonDisplayName(
  taxon:
    | Pick<
        Taxon,
        "common_name" | "common_name_es" | "common_name_en" | "taxon_id"
      >
    | null,
  fallbackTaxonId?: string | number | null
) {
  return (
    taxon?.common_name_es ??
    taxon?.common_name ??
    taxon?.common_name_en ??
    formatTaxonId(fallbackTaxonId ?? taxon?.taxon_id)
  );
}

export function getTaxonSubtitle(
  taxon:
    | Pick<
        Taxon,
        "difficulty_label_es" | "scientific_name" | "subcategory_es"
      >
    | null
) {
  return [taxon?.subcategory_es, taxon?.difficulty_label_es]
    .filter(Boolean)
    .join(" · ");
}

export function formatTaxonId(taxonId: string | number | null | undefined) {
  if (taxonId === null || taxonId === undefined || taxonId === "") {
    return "Especie sin nombre";
  }

  return String(taxonId)
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function fetchTaxaByIds(taxonIds: Array<string | number>) {
  const uniqueTaxonIds = Array.from(new Set(taxonIds.map((taxonId) => String(taxonId))));

  if (uniqueTaxonIds.length === 0) {
    return { data: [] as Taxon[], error: null };
  }

  const { data, error } = await supabase
    .from("taxa")
    .select(taxonBaseSelect)
    .in("taxon_id", uniqueTaxonIds);

  return {
    data: (data ?? []) as Taxon[],
    error
  };
}
