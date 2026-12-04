/**
 * Normalizes an ingredient name for lookup in the lexicon.
 *
 * Used on both sides of a lookup: on names from the taxonomy when the lexicon
 * is built, and on ingredients from a text when it is evaluated. Both must use
 * exactly this function, otherwise equal names do not match.
 *
 * - Unicode NFC, so "ü" is one code point whether it was typed composed or as
 *   "u" plus a combining diaeresis
 * - German lowercase; "ß" stays "ß"
 * - dash variants (hyphen, non-breaking hyphen, en and em dash, minus) become "-"
 * - whitespace is trimmed and collapsed to single spaces
 */
export function normalizeName(name: string): string {
  return name
    .normalize("NFC")
    .toLocaleLowerCase("de")
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}
