/**
 * Builds data/build/lexicon.json from the downloaded taxonomies and prints
 * statistics, problems found in the source data and timings.
 *
 * Usage: node scripts/data/build-lexicon.ts
 * Requires: scripts/data/download-taxonomies.sh
 *
 * The lexicon is derived from the Open Food Facts taxonomies and published
 * under the ODbL, like the product data.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Lexicon, Status } from "../../src/evaluator/types.ts";
import { buildLexicon } from "../../src/taxonomy/lexicon.ts";
import { parseTaxonomy } from "../../src/taxonomy/parse.ts";
import { resolveVeganStatus } from "../../src/taxonomy/resolve.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const TAXONOMY_DIR = join(ROOT, "data/raw/taxonomies");
const OUTPUT = join(ROOT, "data/build/lexicon.json");
const FILES = ["ingredients.txt", "additives.txt"];

function main(): void {
  const timings: [string, number][] = [];
  const time = <T>(label: string, run: () => T): T => {
    const start = performance.now();
    const result = run();
    timings.push([label, performance.now() - start]);
    return result;
  };

  for (const file of FILES) {
    if (!existsSync(join(TAXONOMY_DIR, file))) {
      fail(`missing ${join(TAXONOMY_DIR, file)}, run scripts/data/download-taxonomies.sh first`);
    }
  }

  const taxonomies = time("parse", () =>
    FILES.map((file) => parseTaxonomy(readFileSync(join(TAXONOMY_DIR, file), "utf8"))),
  );
  const resolution = time("resolve", () => resolveVeganStatus(taxonomies));
  const { lexicon, collisions } = time("build lexicon", () => buildLexicon(resolution));

  const revision = readPin("OFF_TAXONOMY_REV");
  const json = time("serialize", () => serialize(lexicon, revision));
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, json);

  const warnings = taxonomies.flatMap((taxonomy) => taxonomy.warnings);
  report("parser warnings", warnings);
  report("missing parents", resolution.missingParents);
  report("ambiguous parents", resolution.ambiguousParents);
  report("cycles", resolution.cycles);
  report("invalid vegan values", resolution.invalidValues);
  report(
    "name collisions (more cautious entry kept)",
    collisions.map((c) => `${c.name}: ${c.entries.join(", ")} → ${c.kept}`),
  );

  const counts: Record<Status, number> = { yes: 0, no: 0, maybe: 0, unknown: 0 };
  for (const entry of lexicon.values()) counts[entry.vegan]++;
  const ids = new Set([...lexicon.values()].map((entry) => entry.id));
  console.log(`\nlexicon: ${lexicon.size} names for ${ids.size} entries`);
  for (const [status, count] of Object.entries(counts)) {
    console.log(`  ${status.padEnd(8)} ${count} names`);
  }
  console.log(`written: ${OUTPUT} (${Buffer.byteLength(json)} bytes)`);

  console.log("\ntimings:");
  for (const [label, ms] of timings) console.log(`  ${label.padEnd(14)} ${ms.toFixed(1)} ms`);
}

/** One entry per line and sorted by name, so diffs between versions stay readable. */
function serialize(lexicon: Lexicon, revision: string): string {
  const lines = [...lexicon]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, entry]) => `    ${JSON.stringify(name)}: ${JSON.stringify(entry)}`);
  return [
    "{",
    `  "source": ${JSON.stringify(`Open Food Facts taxonomies, openfoodfacts-server@${revision}`)},`,
    `  "license": "ODbL-1.0",`,
    `  "entries": {`,
    lines.join(",\n"),
    "  }",
    "}",
    "",
  ].join("\n");
}

/** Reads one value from data/source.env (simple KEY=value lines). */
function readPin(key: string): string {
  const text = readFileSync(join(ROOT, "data/source.env"), "utf8");
  const match = new RegExp(`^${key}=(.*)$`, "m").exec(text);
  if (!match?.[1]) fail(`${key} not found in data/source.env`);
  return match[1].trim();
}

function report(title: string, items: string[]): void {
  console.log(`${title}: ${items.length}`);
  for (const item of items.slice(0, 5)) console.log(`  ${item}`);
  if (items.length > 5) console.log(`  ... and ${items.length - 5} more`);
}

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

main();
