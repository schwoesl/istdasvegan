import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeName } from "./normalize.ts";

test("lowercases German text and keeps umlauts", () => {
  assert.equal(normalizeName("HASELNÜSSE"), "haselnüsse");
});

test("keeps ß instead of converting it to ss", () => {
  assert.equal(normalizeName("Hühnereiweiß"), "hühnereiweiß");
});

test("composed and decomposed umlauts give the same result", () => {
  const composed = "Haselnüsse";
  const decomposed = "Haselnüsse"; // "u" + combining diaeresis
  assert.notEqual(composed, decomposed);
  assert.equal(normalizeName(decomposed), normalizeName(composed));
});

test("unifies dash variants to a hyphen", () => {
  for (const dash of ["‐", "‑", "‒", "–", "—", "−"]) {
    assert.equal(normalizeName(`Magermilch${dash}Pulver`), "magermilch-pulver");
  }
});

test("trims and collapses whitespace", () => {
  assert.equal(normalizeName("  Mono-  und\tDiglyceride \n"), "mono- und diglyceride");
});

test("returns an empty string for blank input", () => {
  assert.equal(normalizeName("   "), "");
});
