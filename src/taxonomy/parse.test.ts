import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTaxonomy, splitNames } from "./parse.ts";

// Small excerpts in the format of the Open Food Facts taxonomies (ODbL).
const SAMPLE = `
# Ingredients

stopwords:de: aus, mit, und

< en: dairy
en: milk, milk ingredients
de: Milch, Milchbestandteile
vegan:en: no
vegetarian:en: yes

< en: milk powder
en: skimmed milk powder, nonfat dry milk
de: Magermilchpulver, Magermilch-Pulver
`;

test("parses entries with id, names, parents and properties", () => {
  const { entries, warnings } = parseTaxonomy(SAMPLE);
  assert.deepEqual(warnings, []);
  assert.equal(entries.length, 2);

  const [milk, powder] = entries;
  assert.equal(milk?.id, "en:milk");
  assert.deepEqual(milk?.names.get("de"), ["Milch", "Milchbestandteile"]);
  assert.deepEqual(milk?.parents, [{ lang: "en", name: "dairy" }]);
  assert.equal(milk?.properties.get("vegan:en"), "no");

  assert.equal(powder?.id, "en:skimmed-milk-powder");
  assert.deepEqual(powder?.names.get("en"), ["skimmed milk powder", "nonfat dry milk"]);
  assert.equal(powder?.properties.get("vegan:en"), undefined);
});

test("reads a property line as property, not as names", () => {
  const { entries } = parseTaxonomy("en: sugar\nvegan:en: maybe");
  assert.deepEqual([...(entries[0]?.names.keys() ?? [])], ["en"]);
  assert.equal(entries[0]?.properties.get("vegan:en"), "maybe");
});

test("collects stopwords per language without creating an entry", () => {
  const { entries, stopwords } = parseTaxonomy(SAMPLE);
  assert.deepEqual(stopwords.get("de"), ["aus", "mit", "und"]);
  assert.ok(entries.every((entry) => !entry.id.startsWith("stopwords")));
});

test("keeps parents in other languages", () => {
  const { entries } = parseTaxonomy("< de: Joghurtpulver\nde: Joghurtpulver mit Kulturen");
  assert.deepEqual(entries[0]?.parents, [{ lang: "de", name: "Joghurtpulver" }]);
});

test("supports several parents", () => {
  const { entries } = parseTaxonomy("< en: sugar\n< en: syrup\nen: caramel syrup");
  assert.equal(entries[0]?.parents.length, 2);
});

test("keeps xx names valid for all languages", () => {
  const { entries } = parseTaxonomy("en: E120, Cochineal\nxx: E120\nvegan:en: no");
  assert.deepEqual(entries[0]?.names.get("xx"), ["E120"]);
  assert.equal(entries[0]?.id, "en:e120");
});

test("accepts three-letter and regional language codes", () => {
  const { entries, warnings } = parseTaxonomy(
    "en: milk\nals: Milcherzeugnis\nnl_be: melk\npt-br: leite",
  );
  assert.deepEqual(warnings, []);
  assert.deepEqual(entries[0]?.names.get("als"), ["Milcherzeugnis"]);
  assert.deepEqual(entries[0]?.names.get("nl_be"), ["melk"]);
});

test("merges repeated lines of the same language", () => {
  const { entries } = parseTaxonomy("en: a\nde: b\nde: c");
  assert.deepEqual(entries[0]?.names.get("de"), ["b", "c"]);
});

test("takes the id from the first names line, whatever its language", () => {
  const { entries } = parseTaxonomy("fr: lait cru\nen: raw milk");
  assert.equal(entries[0]?.id, "fr:lait-cru");
});

test("splits names at commas but not at escaped commas", () => {
  assert.deepEqual(splitNames("1\\,2-Propandiol, Propylenglykol"), [
    "1,2-Propandiol",
    "Propylenglykol",
  ]);
});

test("ignores empty names", () => {
  assert.deepEqual(splitNames(" a , , b ,"), ["a", "b"]);
});

test("warns about unrecognized lines and keeps parsing", () => {
  const { entries, warnings } = parseTaxonomy("en: sugar\nthis is not valid");
  assert.equal(entries.length, 1);
  assert.deepEqual(warnings, ["line 2: unrecognized line: this is not valid"]);
});

test("warns about blocks with parents or properties but no names", () => {
  const { entries, warnings } = parseTaxonomy("< en: dairy\nvegan:en: no");
  assert.equal(entries.length, 0);
  assert.deepEqual(warnings, ["line 1: block without names is skipped"]);
});

test("warns about duplicate entries", () => {
  const { warnings } = parseTaxonomy("en: sugar\n\nen: Sugar");
  assert.deepEqual(warnings, ["line 3: duplicate entry en:sugar"]);
});

test("handles Windows line endings", () => {
  const { entries } = parseTaxonomy("en: sugar\r\nvegan:en: maybe\r\n");
  assert.equal(entries[0]?.properties.get("vegan:en"), "maybe");
});
