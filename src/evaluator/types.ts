/** Vegan status of a single ingredient. */
export type Status = "yes" | "no" | "maybe" | "unknown";

/** What the lexicon knows about one ingredient name. */
export type LexiconEntry = {
  /** Taxonomy entry ID; all synonyms of an ingredient share it. */
  id: string;
  vegan: Status;
};

/** Normalized ingredient name (see normalizeName) → entry. */
export type Lexicon = Map<string, LexiconEntry>;
