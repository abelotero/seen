import { supabase } from "./supabase";
import { Alias, Taxon } from "../types/database";

export const taxonSearchSelect =
  "taxon_id, common_name_es, common_name_en, scientific_name, subcategory_es, difficulty_label_es, seen_score";

const aliasSearchSelect = "alias_id, alias, language, alias_type, taxon_id";

const genericAliasTerms: Record<string, string[]> = {
  aguila: ["aguila", "ave"],
  ave: ["ave"],
  ballena: ["ballena", "cetaceo"],
  cocodrilo: ["cocodrilo", "reptil"],
  delfin: ["delfin", "cetaceo"],
  mono: ["mono", "primate"],
  orangutan: ["orangutan", "primate"],
  oso: ["oso"],
  pinguino: ["pinguino", "ave"],
  shark: ["shark", "tiburon"],
  tiburon: ["tiburon", "shark"],
  tortuga: ["tortuga", "reptil"]
};

type TaxaSearchData = {
  aliases: Alias[];
  taxa: Taxon[];
};

let cachedSearchData: TaxaSearchData | null = null;

export async function fetchTaxaSearchData(forceRefresh = false) {
  if (cachedSearchData && !forceRefresh) {
    return { data: cachedSearchData, error: null };
  }

  const [taxaResponse, aliasesResponse] = await Promise.all([
    supabase
      .from("taxa")
      .select(taxonSearchSelect)
      .order("common_name_es", { ascending: true }),
    supabase.from("aliases").select(aliasSearchSelect)
  ]);

  if (taxaResponse.error || aliasesResponse.error) {
    return {
      data: null,
      error: taxaResponse.error ?? aliasesResponse.error
    };
  }

  cachedSearchData = {
    aliases: (aliasesResponse.data ?? []) as Alias[],
    taxa: (taxaResponse.data ?? []) as Taxon[]
  };

  return { data: cachedSearchData, error: null };
}

export function searchTaxaLocally({
  aliases,
  limit,
  query,
  taxa
}: TaxaSearchData & {
  limit?: number;
  query: string;
}) {
  const normalizedQuery = normalizeSearchText(query);

  if (normalizedQuery.length < 2) {
    return taxa;
  }

  const taxonById = new Map(taxa.map((taxon) => [String(taxon.taxon_id), taxon]));
  const aliasesByTaxonId = groupAliasesByTaxonId(aliases);
  const genericTerms = getGenericTerms(normalizedQuery, aliases);
  const ranked = new Map<string, { rank: number; taxon: Taxon }>();

  function addTaxon(taxon: Taxon, rank: number) {
    const key = String(taxon.taxon_id);
    const existing = ranked.get(key);

    if (!existing || rank < existing.rank) {
      ranked.set(key, { rank, taxon });
    }
  }

  taxa.forEach((taxon) => {
    const taxonAliases = aliasesByTaxonId.get(String(taxon.taxon_id)) ?? [];
    const rank = getTaxonRank(taxon, taxonAliases, normalizedQuery);

    if (rank !== null) {
      addTaxon(taxon, rank);
    }
  });

  genericTerms.forEach((term) => {
    taxa.forEach((taxon) => {
      const taxonAliases = aliasesByTaxonId.get(String(taxon.taxon_id)) ?? [];
      const rank = getTaxonRank(taxon, taxonAliases, term);

      if (rank !== null) {
        addTaxon(taxon, Math.max(rank, 3));
      }
    });
  });

  aliases
    .filter((alias) => alias.taxon_id !== null && aliasMatches(alias, normalizedQuery))
    .forEach((alias) => {
      const taxon = taxonById.get(String(alias.taxon_id));

      if (taxon) {
        addTaxon(taxon, getAliasRank(alias, normalizedQuery));
      }
    });

  const results = Array.from(ranked.values())
    .sort((left, right) => {
      if (left.rank !== right.rank) {
        return left.rank - right.rank;
      }

      return (left.taxon.common_name_es ?? "").localeCompare(
        right.taxon.common_name_es ?? "",
        "es",
        { sensitivity: "base" }
      );
    })
    .map(({ taxon }) => taxon);

  return typeof limit === "number" ? results.slice(0, limit) : results;
}

export function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function getTaxonRank(taxon: Taxon, aliases: Alias[], query: string) {
  const commonNameEs = normalizeSearchText(taxon.common_name_es ?? "");
  const commonNameEn = normalizeSearchText(taxon.common_name_en ?? "");
  const scientificName = normalizeSearchText(taxon.scientific_name ?? "");
  const subcategory = normalizeSearchText(taxon.subcategory_es ?? "");
  const normalizedAliases = aliases.map((alias) =>
    normalizeSearchText(alias.alias ?? "")
  );

  if (
    commonNameEs === query ||
    commonNameEn === query ||
    normalizedAliases.some((alias) => alias === query)
  ) {
    return 1;
  }

  if (
    startsWithQuery(commonNameEs, query) ||
    startsWithQuery(commonNameEn, query) ||
    normalizedAliases.some((alias) => startsWithQuery(alias, query))
  ) {
    return 2;
  }

  if (
    wordsStartWithQuery(commonNameEs, query) ||
    wordsStartWithQuery(commonNameEn, query) ||
    normalizedAliases.some((alias) => wordsStartWithQuery(alias, query))
  ) {
    return 3;
  }

  if (
    scientificName.includes(query) ||
    wordEqualsOrStartsWithQuery(subcategory, query)
  ) {
    return 4;
  }

  return null;
}

function getAliasRank(alias: Alias, query: string) {
  const normalizedAlias = normalizeSearchText(alias.alias ?? "");

  if (normalizedAlias === query) {
    return 1;
  }

  if (startsWithQuery(normalizedAlias, query)) {
    return 2;
  }

  if (wordsStartWithQuery(normalizedAlias, query)) {
    return 3;
  }

  return 4;
}

function aliasMatches(alias: Alias, query: string) {
  return getAliasRank(alias, query) < 4;
}

function getGenericTerms(query: string, aliases: Alias[]) {
  const terms = new Set(genericAliasTerms[query] ?? []);

  aliases
    .filter((alias) => {
      const aliasText = normalizeSearchText(alias.alias ?? "");
      const aliasType = normalizeSearchText(alias.alias_type ?? "");

      return (
        alias.taxon_id === null &&
        aliasType === "generic" &&
        (aliasText === query ||
          startsWithQuery(aliasText, query) ||
          wordsStartWithQuery(aliasText, query))
      );
    })
    .forEach((alias) => {
      const aliasText = normalizeSearchText(alias.alias ?? "");

      if (aliasText) {
        terms.add(aliasText);
      }

      (genericAliasTerms[aliasText] ?? []).forEach((term) => terms.add(term));
    });

  return Array.from(terms).filter((term) => term.length >= 2);
}

function groupAliasesByTaxonId(aliases: Alias[]) {
  const grouped = new Map<string, Alias[]>();

  aliases.forEach((alias) => {
    if (alias.taxon_id === null) {
      return;
    }

    const key = String(alias.taxon_id);
    const existing = grouped.get(key) ?? [];

    existing.push(alias);
    grouped.set(key, existing);
  });

  return grouped;
}

function startsWithQuery(value: string, query: string) {
  return value.startsWith(query);
}

function wordsStartWithQuery(value: string, query: string) {
  return getWords(value).some((word) => word.startsWith(query));
}

function wordEqualsOrStartsWithQuery(value: string, query: string) {
  return getWords(value).some(
    (word) =>
      word === query ||
      word === `${query}s` ||
      (query.length >= 4 && word.startsWith(query))
  );
}

function getWords(value: string) {
  return value.split(/[^a-z0-9]+/).filter(Boolean);
}
