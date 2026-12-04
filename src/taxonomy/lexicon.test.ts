import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLexicon } from "./lexicon.ts";
import { parseTaxonomy } from "./parse.ts";
import { resolveVeganStatus } from "./resolve.ts";

function lexiconOf(...texts: string[]) {
  return buildLexicon(resolveVeganStatus(texts.map(parseTaxonomy)));
}

// Small excerpts in the format of the Open Food Facts taxonomies (ODbL).
const DAIRY = `
en: milk
de: Milch
vegan:en: no

< en: milk
en: skimmed milk powder
de: Magermilchpulver, Magermilch-Pulver
fr: lait écrémé en poudre
`;

test("maps every German synonym to the same entry and inherited status", () => {
  const { lexicon } = lexiconOf(DAIRY);
  const expected = { id: "en:skimmed-milk-powder", vegan: "no" };
  assert.deepEqual(lexicon.get("magermilchpulver"), expected);
  assert.deepEqual(lexicon.get("magermilch-pulver"), expected);
});

test("normalizes names the same way as the evaluator", () => {
  const { lexicon } = lexiconOf("en: hazelnut\nde: HASELNÜSSE\nvegan:en: yes");
  assert.equal(lexicon.get("haselnüsse")?.vegan, "yes");
});

test("contains German and all-language names only", () => {
  const { lexicon } = lexiconOf(`${DAIRY}\n\nen: E120, carmine\nxx: E120\nvegan:en: no`);
  assert.ok(lexicon.has("e120"));
  assert.ok(!lexicon.has("lait écrémé en poudre"));
  assert.ok(!lexicon.has("skimmed milk powder"));
});

test("keeps the more cautious entry if a name has different statuses", () => {
  const { lexicon, collisions } = lexiconOf(`
en: cream
de: Sahne
vegan:en: no

en: plant cream
de: Sahne, Pflanzensahne
vegan:en: yes
`);
  assert.deepEqual(lexicon.get("sahne"), { id: "en:cream", vegan: "no" });
  assert.deepEqual(collisions, [
    { name: "sahne", entries: ["en:cream (no)", "en:plant-cream (yes)"], kept: "en:cream (no)" },
  ]);
});

test("does not report names shared by entries with the same status", () => {
  const { collisions } = lexiconOf(
    "en: a\nde: Gleich\nvegan:en: yes\n\nen: b\nde: gleich\nvegan:en: yes",
  );
  assert.deepEqual(collisions, []);
});

test("skips names that are empty after normalization", () => {
  const { lexicon } = lexiconOf("en: odd\nde: \u2003");
  assert.equal(lexicon.size, 0);
});
