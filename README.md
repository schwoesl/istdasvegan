# Ist das vegan?

A Progressive Web App (PWA) that tells you whether a food product is vegan, fully offline and on your device.

> **Status:** Just started development

## Planned Features

- **Barcode scan:** scan a product barcode with your phone camera and get an instant result.
- **Ingredient photo:** no barcode or unknown product? Photograph the ingredient list and it is read on the device (OCR).
- **Clear result:** *vegan*, *not vegan* or *unclear*. When recognition fails or an ingredient is ambiguous, the app says *unclear*.
- **Vegan alternatives:** for non-vegan products, the app suggests similar vegan products.
- **Offline first:** after a one-time download of the product data, everything runs locally.
- **Private by design:** no images or scans leave your device, and no network requests are made while scanning.
- **Self-hostable:** shipped as a Docker image containing the app and the product data.


## Development

Requires Node.js 24 or newer. On NixOS, `nix-shell` provides all tools.

```bash
npm ci           # install dev dependencies
npm run check    # type check, lint and tests
npm run format   # fix formatting and safe lint issues
```

## Product data

The app uses the [Open Food Facts](https://world.openfoodfacts.org) product
database, published as Parquet on
[Hugging Face](https://huggingface.co/datasets/openfoodfacts/product-database).
The version is pinned in `data/source.env` so builds are reproducible.

### Download

Requires `curl`, `sha256sum` (or `shasum` on macOS) and about 8 GB of free disk space.

```bash
./scripts/data/download.sh
```

The file is saved to `data/raw/` (not committed). Interrupted downloads resume
on the next run; the file is verified against the pinned SHA-256.

### Extract

Requires [DuckDB](https://duckdb.org) and the downloaded dump.

```bash
./scripts/data/extract.sh
```

Shrinks the dump to German products with a scannable barcode and the columns
the app needs (see `scripts/data/extract.sql`). The result is saved to
`data/build/products.parquet` (not committed).

### Ingredient lexicon

The vegan status of single ingredients comes from the Open Food Facts
[taxonomies](https://github.com/openfoodfacts/openfoodfacts-server/tree/main/taxonomies)
for ingredients and additives, pinned in `data/source.env`.

```bash
./scripts/data/download-taxonomies.sh   # into data/raw/taxonomies/
node scripts/data/build-lexicon.ts      # → data/build/lexicon.json
```

The lexicon maps every German ingredient name to its vegan status
(yes / no / maybe / unknown), with statuses inherited from parent entries
already resolved. The build prints problems found in the source data.

To update the taxonomies, take a commit from the
[repository history](https://github.com/openfoodfacts/openfoodfacts-server/commits/main),
set it as `OFF_TAXONOMY_REV` and update both SHA-256 values in
`data/source.env`.

### Updating the pinned product dump

The dataset gets new commits several times a day. To pin a newer one:

1. Open the [dataset history](https://huggingface.co/datasets/openfoodfacts/product-database/commits/main)
   and copy the full hash of the commit you want.
2. Open the changes for that commit.
3. Update `data/source.env`:
   - `OFF_REV`: the full commit hash
   - `OFF_SHA256`: the value after `oid sha256:`
   - `OFF_SIZE`: the value after `size`
4. Run `./scripts/data/download.sh`.

### License

The Open Food Facts database is available under the
[Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).
The taxonomies have no explicit license; this project treats them as ODbL as
well. Data derived from either, such as the lexicon, is shared under the ODbL.