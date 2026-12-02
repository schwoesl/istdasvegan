-- Shrinks the raw OFF dump to German products and the columns the app needs.
-- Values are copied unchanged; evaluating them (e.g. the vegan verdict) is a
-- separate later step. Run via scripts/data/extract.sh, which sets the paths.

COPY (
  SELECT
    -- Identification and display
    code,                        -- barcode (EAN-8/13, GTIN-14) as text, keeps leading
                                 -- zeros; the lookup key when scanning
    product_name,                -- product name per language, list of {lang, text};
                                 -- lang 'main' is the name in the product's main language
    brands,                      -- brand(s) as free text, comma-separated
                                 -- (e.g. "Bijou, Nordischer Roter Glühwein")
    quantity,                    -- package size as free text, not normalized
                                 -- (e.g. "830 g", "750ml")
    lang,                        -- main language of the product (mostly 'de');
                                 -- tells which entry 'main' in the name lists means
    categories_tags,             -- product categories from OFF's taxonomy, general to
                                 -- specific (e.g. en:dairies, en:cheeses); main signal
                                 -- for finding similar products as alternatives

    -- Ingredients: different views of the same ingredient list.
    ingredients_text,            -- original package text, per language ({lang, text});
                                 -- for display, keeps brackets and percentages
    ingredients,                 -- OFF's parsed list as JSON, nested (sub-ingredients
                                 -- inside their parent), with "vegan": yes/no/maybe
                                 -- per ingredient; main source for the verdict
    ingredients_analysis_tags,   -- OFF's product-level summary, e.g. en:vegan,
                                 -- en:non-vegan; cheap first signal

    -- Labels and other tags
    labels_tags,                 -- labels and certifications printed on the package,
                                 -- e.g. en:vegan, en:european-vegetarian-union-vegan
    allergens_tags,              -- declared allergens, e.g. en:milk, en:eggs; milk, eggs,
                                 -- fish, crustaceans and molluscs are always animal-based
    additives_tags,              -- additives as E-numbers, e.g. en:e120 (carmine,
                                 -- made from insects); some are of animal origin
    -- traces_tags is left out on purpose: traces are ignored by the app.

    -- Data quality and freshness
    ingredients_n,               -- number of ingredients OFF parsed from the text
    known_ingredients_n,         -- ... of which OFF's taxonomy recognized
    unknown_ingredients_n        -- ... of which it did not; many unknown = unreliable

  FROM read_parquet(getvariable('input'))
  -- Only the normalized tag. Variants like en:deutschland or en:Allemagne
  -- (~40 products in total) are skipped on purpose: too few to matter.
  WHERE list_contains(countries_tags, 'en:germany')
    -- Only scannable barcodes: EAN-8, EAN-13 and GTIN-14
    -- (OFF already pads UPC-A to 13 digits).
    AND regexp_full_match(code, '[0-9]{8}|[0-9]{13,14}')
  ORDER BY code
) TO (getvariable('output')) (FORMAT parquet, COMPRESSION zstd);
