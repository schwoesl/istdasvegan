import assert from "node:assert/strict";
import { test } from "node:test";
import type { Status } from "../evaluator/types.ts";
import { parseTaxonomy } from "./parse.ts";
import { moreCautious, resolveVeganStatus } from "./resolve.ts";

/** Parses the given taxonomy texts and returns the status per entry ID. */
function resolve(...texts: string[]) {
  const resolution = resolveVeganStatus(texts.map(parseTaxonomy));
  const byId = new Map<string, Status>();
  for (const [entry, status] of resolution.status) byId.set(entry.id, status);
  return { ...resolution, byId };
}

// Small excerpts in the format of the Open Food Facts taxonomies (ODbL).
const DAIRY = `
en: dairy

< en: dairy
en: milk
de: Milch
vegan:en: no

< en: milk
en: milk powder

< en: milk powder
en: skimmed milk powder
de: Magermilchpulver
`;

test("inherits the status over several levels", () => {
  const { byId } = resolve(DAIRY);
  assert.equal(byId.get("en:skimmed-milk-powder"), "no");
  assert.equal(byId.get("en:milk-powder"), "no");
});

test("is unknown without own status and without parents", () => {
  const { byId } = resolve(DAIRY);
  assert.equal(byId.get("en:dairy"), "unknown");
});

test("an own property wins over the parents", () => {
  const { byId } = resolve(`${DAIRY}\n< en: milk\nen: lactic acid\nde: Milchsäure\nvegan:en: yes`);
  assert.equal(byId.get("en:lactic-acid"), "yes");
});

test("finds parents referenced in another language", () => {
  const { byId } = resolve(`${DAIRY}\n< de: Magermilchpulver\nen: skimmed milk powder mix`);
  assert.equal(byId.get("en:skimmed-milk-powder-mix"), "no");
});

test("finds parents whose name is written differently", () => {
  const { byId } = resolve(`${DAIRY}\n< en:   Skimmed  Milk Powder\nen: special powder`);
  assert.equal(byId.get("en:special-powder"), "no");
});

test("takes the most cautious status of several parents", () => {
  const { byId } = resolve(`
en: plant
vegan:en: yes

en: sweetener
vegan:en: maybe

en: animal
vegan:en: no

< en: plant
< en: sweetener
en: syrup

< en: plant
< en: animal
en: mixture
`);
  assert.equal(byId.get("en:syrup"), "maybe");
  assert.equal(byId.get("en:mixture"), "no");
});

test("a parent without status does not override a known one", () => {
  const { byId } = resolve(`
en: plant
vegan:en: yes

en: preparation

< en: plant
< en: preparation
en: vegetable broth
`);
  assert.equal(byId.get("en:vegetable-broth"), "yes");
});

test("finds parents among names valid for all languages", () => {
  const { byId } = resolve("en: E100, curcumin\nxx: E100\nvegan:en: yes\n\n< en: E100\nen: E100a");
  assert.equal(byId.get("en:e100a"), "yes");
});

test("resolves parents across several taxonomies", () => {
  const { byId } = resolve(DAIRY, "< en: milk\nen: E966, lactitol");
  assert.equal(byId.get("en:e966"), "no");
});

test("reports missing parents and stays unknown", () => {
  const { byId, missingParents } = resolve("< en: nothing\nen: orphan");
  assert.equal(byId.get("en:orphan"), "unknown");
  assert.deepEqual(missingParents, ["en:orphan → en: nothing"]);
});

test("detects cycles without endless recursion", () => {
  const { byId, cycles } = resolve("< en: b\nen: a\n\n< en: a\nen: b");
  assert.equal(byId.get("en:a"), "unknown");
  assert.equal(byId.get("en:b"), "unknown");
  assert.deepEqual(cycles, ["en:a → en:b → en:a"]);
});

test("uses all entries for an ambiguous parent name and reports it", () => {
  const { byId, ambiguousParents } = resolve(`
en: cream
vegan:en: no

en: cream, plant cream
vegan:en: yes

< en: cream
en: cream sauce
`);
  assert.equal(byId.get("en:cream-sauce"), "no");
  assert.deepEqual(ambiguousParents, ["en:cream-sauce → en: cream"]);
});

test("reports invalid vegan values and ignores them", () => {
  const { byId, invalidValues } = resolve("en: odd\nvegan:en: perhaps");
  assert.equal(byId.get("en:odd"), "unknown");
  assert.deepEqual(invalidValues, ["en:odd: vegan:en: perhaps"]);
});

test("orders statuses from most to least cautious", () => {
  assert.equal(moreCautious("yes", "no"), "no");
  assert.equal(moreCautious("maybe", "yes"), "maybe");
  assert.equal(moreCautious("unknown", "yes"), "yes");
  assert.equal(moreCautious("unknown", "unknown"), "unknown");
});
