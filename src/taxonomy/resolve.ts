/**
 * Resolves the vegan status of every taxonomy entry, including entries that
 * only inherit it from their parents:
 *
 *   Magermilchpulver → milk powder → milk (vegan:en: no)  ⇒  no
 *
 * Rules:
 * 1. An entry's own vegan property wins ("Milchsäure" is vegan although its
 *    parent chain might suggest otherwise).
 * 2. Otherwise the most cautious status of all parents is used:
 *    no > maybe > yes > unknown. A parent without any status ("unknown")
 *    adds no information, so it never overrides a known status.
 * 3. Without own property and without parents with a status: unknown.
 */

import { normalizeName } from "../evaluator/normalize.ts";
import type { Status } from "../evaluator/types.ts";
import type { Taxonomy, TaxonomyEntry } from "./parse.ts";

export type Resolution = {
  /** Resolved status per entry. */
  status: Map<TaxonomyEntry, Status>;
  /** Parent references that match no entry, e.g. "en:foo → en: bar". */
  missingParents: string[];
  /** Parent references that match several entries; all of them are used. */
  ambiguousParents: string[];
  /** Circular parent chains, e.g. "en:a → en:b → en:a". */
  cycles: string[];
  /** Vegan properties with a value other than yes, no or maybe. */
  invalidValues: string[];
};

const CAUTION: Record<Status, number> = { no: 3, maybe: 2, yes: 1, unknown: 0 };

/** Returns the more cautious of two statuses. */
export function moreCautious(a: Status, b: Status): Status {
  return CAUTION[a] >= CAUTION[b] ? a : b;
}

/**
 * Resolves all entries of the given taxonomies together, so a parent can be
 * found even if it is defined in another taxonomy file.
 */
export function resolveVeganStatus(taxonomies: Taxonomy[]): Resolution {
  const entries = taxonomies.flatMap((taxonomy) => taxonomy.entries);
  const index = buildNameIndex(entries);
  const result: Resolution = {
    status: new Map(),
    missingParents: [],
    ambiguousParents: [],
    cycles: [],
    invalidValues: [],
  };
  const reported = new Set<string>();
  const report = (list: string[], message: string) => {
    if (!reported.has(message)) {
      reported.add(message);
      list.push(message);
    }
  };

  // Entries on the current path, to detect cycles.
  const visiting: TaxonomyEntry[] = [];

  function statusOf(entry: TaxonomyEntry): Status {
    const known = result.status.get(entry);
    if (known) return known;

    const cycleStart = visiting.indexOf(entry);
    if (cycleStart !== -1) {
      const chain = [...visiting.slice(cycleStart), entry].map((e) => e.id);
      report(result.cycles, chain.join(" → "));
      return "unknown";
    }

    const own = ownStatus(entry, (message) => report(result.invalidValues, message));
    if (own) {
      result.status.set(entry, own);
      return own;
    }

    visiting.push(entry);
    let status: Status = "unknown";
    for (const parent of entry.parents) {
      const reference = `${entry.id} → ${parent.lang}: ${parent.name}`;
      const candidates = findParent(index, parent.lang, parent.name);
      if (candidates.length === 0) report(result.missingParents, reference);
      if (candidates.length > 1) report(result.ambiguousParents, reference);
      for (const candidate of candidates) {
        status = moreCautious(status, statusOf(candidate));
      }
    }
    visiting.pop();

    result.status.set(entry, status);
    return status;
  }

  for (const entry of entries) statusOf(entry);
  return result;
}

/** The entry's own vegan property, if it has a valid one. */
function ownStatus(entry: TaxonomyEntry, reportInvalid: (message: string) => void) {
  const value = entry.properties.get("vegan:en");
  if (value === undefined) return undefined;
  if (value === "yes" || value === "no" || value === "maybe") return value;
  reportInvalid(`${entry.id}: vegan:en: ${value}`);
  return undefined;
}

/** Index from "language:normalized name" to all entries with that name. */
function buildNameIndex(entries: TaxonomyEntry[]): Map<string, TaxonomyEntry[]> {
  const index = new Map<string, TaxonomyEntry[]>();
  for (const entry of entries) {
    for (const [lang, names] of entry.names) {
      for (const name of names) {
        const key = `${lang}:${normalizeName(name)}`;
        const list = index.get(key) ?? [];
        if (!list.includes(entry)) list.push(entry);
        index.set(key, list);
      }
    }
  }
  return index;
}

/** Finds a parent by name; names valid for all languages ("xx") also count. */
function findParent(
  index: Map<string, TaxonomyEntry[]>,
  lang: string,
  name: string,
): TaxonomyEntry[] {
  const normalized = normalizeName(name);
  return index.get(`${lang}:${normalized}`) ?? index.get(`xx:${normalized}`) ?? [];
}
