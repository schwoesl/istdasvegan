/**
 * Parser for the Open Food Facts taxonomy format
 * (e.g. taxonomies/food/ingredients.txt in openfoodfacts-server).
 *
 * The format consists of blocks separated by blank lines. Each block is one
 * entry:
 *
 *   # comment
 *   < en: milk powder                      parent, referenced by name
 *   en: skimmed milk powder, nonfat dry milk   names and synonyms per language
 *   de: Magermilchpulver, Magermilch-Pulver
 *   vegan:en: no                           property (key:language: value)
 *
 * A block can also hold filler words instead of an entry:
 *
 *   stopwords:de: aus, mit, und
 *
 * The language "xx" means "valid in all languages" (mostly E-numbers).
 */
import { normalizeName } from "../evaluator/normalize.ts";

export type TaxonomyEntry = {
  /** Language of the first names line plus its first name, e.g. "en:skimmed-milk-powder". */
  id: string;
  /** Names and synonyms per language code. */
  names: Map<string, string[]>;
  /** Parent references by name; resolved to entries later. */
  parents: { lang: string; name: string }[];
  /** Properties by "key:language", e.g. "vegan:en" → "no". */
  properties: Map<string, string>;
};

export type Taxonomy = {
  entries: TaxonomyEntry[];
  /** Filler words per language code. */
  stopwords: Map<string, string[]>;
  /** Lines or blocks that could not be used; parsing continues anyway. */
  warnings: string[];
};

// Language codes: two or three letters, optionally with a region or variant
// ("nl_be", "pt-br", "zh_yue", "zh-hans").
const LANG = "[a-z]{2,3}(?:[_-][a-z]{2,4})?";

// Checked in this order: a property line ("vegan:en: no") would otherwise
// also look like a names line.
const PARENT = new RegExp(`^<\\s*(${LANG}):\\s*(.+)$`);
const WORD_LIST = new RegExp(`^(stopwords|synonyms):(${LANG}):\\s*(.*)$`);
const PROPERTY = new RegExp(`^([a-z0-9_]+):(${LANG}):\\s*(.*)$`);
const NAMES = new RegExp(`^(${LANG}):\\s*(.*)$`);

export function parseTaxonomy(text: string): Taxonomy {
  const taxonomy: Taxonomy = { entries: [], stopwords: new Map(), warnings: [] };
  const seenIds = new Set<string>();

  // Line numbers make warnings traceable to the source file.
  const lines = text.split(/\r?\n/);
  let block: { line: string; number: number }[] = [];
  for (const [index, line] of lines.entries()) {
    if (line.trim() === "") {
      parseBlock(block, taxonomy, seenIds);
      block = [];
    } else {
      block.push({ line: line.trim(), number: index + 1 });
    }
  }
  parseBlock(block, taxonomy, seenIds);

  return taxonomy;
}

function parseBlock(
  block: { line: string; number: number }[],
  taxonomy: Taxonomy,
  seenIds: Set<string>,
): void {
  const names = new Map<string, string[]>();
  const parents: TaxonomyEntry["parents"] = [];
  const properties = new Map<string, string>();
  let id: string | undefined;

  for (const { line, number } of block) {
    if (line.startsWith("#")) continue;

    let match = PARENT.exec(line);
    if (match) {
      const [, lang = "", name = ""] = match;
      parents.push({ lang, name: name.trim() });
      continue;
    }

    match = WORD_LIST.exec(line);
    if (match) {
      const [, kind, lang = "", list = ""] = match;
      // Synonym blocks are not used: the German taxonomy has none.
      if (kind === "stopwords") {
        const words = taxonomy.stopwords.get(lang) ?? [];
        words.push(...splitNames(list));
        taxonomy.stopwords.set(lang, words);
      }
      continue;
    }

    match = PROPERTY.exec(line);
    if (match) {
      const [, key = "", lang = "", value = ""] = match;
      properties.set(`${key}:${lang}`, value.trim());
      continue;
    }

    match = NAMES.exec(line);
    if (match) {
      const [, lang = "", list = ""] = match;
      const parsed = splitNames(list);
      if (parsed.length === 0) continue;
      id ??= toId(lang, parsed[0] ?? "");
      names.set(lang, [...(names.get(lang) ?? []), ...parsed]);
      continue;
    }

    taxonomy.warnings.push(`line ${number}: unrecognized line: ${line}`);
  }

  const firstLine = block[0]?.number ?? 0;
  if (!id) {
    // Blocks with only comments or stopwords are fine; anything else lost its names.
    if (parents.length > 0 || properties.size > 0) {
      taxonomy.warnings.push(`line ${firstLine}: block without names is skipped`);
    }
    return;
  }
  if (seenIds.has(id)) {
    taxonomy.warnings.push(`line ${firstLine}: duplicate entry ${id}`);
  }
  seenIds.add(id);
  taxonomy.entries.push({ id, names, parents, properties });
}

/** Splits a comma-separated list; "\," is a literal comma inside a name. */
export function splitNames(list: string): string[] {
  return list
    .split(/(?<!\\),/)
    .map((name) => name.replaceAll("\\,", ",").trim())
    .filter((name) => name !== "");
}

/**
 * Builds an entry ID such as "en:skimmed-milk-powder".
 * shortcut: close to, but not identical with, Open Food Facts' own IDs (OFF
 * e.g. turns "ß" into "ss"); IDs are only used for display and comparison,
 * never for the verdict.
 */
function toId(lang: string, firstName: string): string {
  return `${lang}:${normalizeName(firstName).replaceAll(" ", "-")}`;
}
