/**
 * Builds the lexicon: a lookup table from every German ingredient name and
 * synonym to its taxonomy entry and resolved vegan status.
 *
 *   "magermilchpulver"  → { id: "en:skimmed-milk-powder", vegan: "no" }
 *   "magermilch-pulver" → { id: "en:skimmed-milk-powder", vegan: "no" }
 *
 * Names with the language "xx" (valid in all languages, mostly E-numbers) are
 * included as well.
 */
import { normalizeName } from "../evaluator/normalize.ts";
import type { Lexicon } from "../evaluator/types.ts";
import { moreCautious, type Resolution } from "./resolve.ts";

export type Collision = {
  name: string;
  /** All entries with this name, as "id (status)". */
  entries: string[];
  /** The entry kept in the lexicon. */
  kept: string;
};

export function buildLexicon(
  resolution: Resolution,
  languages: string[] = ["de", "xx"],
): { lexicon: Lexicon; collisions: Collision[] } {
  const lexicon: Lexicon = new Map();
  const conflicts = new Map<string, Set<string>>();

  for (const [entry, vegan] of resolution.status) {
    for (const lang of languages) {
      for (const raw of entry.names.get(lang) ?? []) {
        const name = normalizeName(raw);
        if (name === "") continue;

        const existing = lexicon.get(name);
        if (!existing) {
          lexicon.set(name, { id: entry.id, vegan });
          continue;
        }
        if (existing.id === entry.id) continue;

        // Same name, different entries. Only a different status matters for
        // the verdict; then the more cautious entry is kept.
        if (existing.vegan !== vegan) {
          const seen = conflicts.get(name) ?? new Set([`${existing.id} (${existing.vegan})`]);
          seen.add(`${entry.id} (${vegan})`);
          conflicts.set(name, seen);
          if (moreCautious(vegan, existing.vegan) === vegan) {
            lexicon.set(name, { id: entry.id, vegan });
          }
        }
      }
    }
  }

  const collisions = [...conflicts].map(([name, entries]) => {
    const kept = lexicon.get(name);
    return { name, entries: [...entries], kept: `${kept?.id} (${kept?.vegan})` };
  });
  return { lexicon, collisions };
}
