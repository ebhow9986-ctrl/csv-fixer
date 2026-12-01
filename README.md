# CSV Encoding Fixer

A single static page with two tools: **Fix encoding** and **JSON / table → CSV** (see below). The first tool repairs CSV files with mixed encodings (UTF-8, UTF-8 BOM, Shift_JIS, GB18030/GBK, Windows-1252 / CP1252, and a few relatives). You drop one or more files, check a preview, override the encoding if the guess is wrong, optionally merge files that already share the same headers, and download UTF-8 — with or without a BOM for Excel on Windows.

**Files never leave the browser.** There is no server, no account, and no tracking or analytics script. Detection and conversion run in JavaScript with `TextDecoder`.

This is a free companion to [sheetstack-lite](https://github.com/ebhow9986-ctrl/sheetstack-lite) (command-line merge and clean) and the paid [Sheetstack](https://ebhow.gumroad.com/l/sheetstack) toolkit (chunked reads, split, Excel summary). The page itself does not claim Google Sheets or WPS compatibility.

## Use it locally

Open `index.html` in a current desktop browser (Chrome, Firefox, Edge, or Safari). You do not need to build anything.

1. Drop or choose one or more `.csv` files.
2. Confirm the detected encoding, or pick another one and watch the preview.
3. Optional: turn on “Merge files that share the same headers.” Different headers are not forced together (that is what sheetstack-lite’s `--normalize-headers` is for).
4. Download UTF-8. A BOM is on by default so Excel on Windows does not mojibake CJK text. Several outputs are packed into an uncompressed zip, still built in the browser.

The static HTML (title, meta description, heading, and a short FAQ) is Japanese, so search engines and visitors without JavaScript see Japanese text about Excel CSV 文字化け. On load, the script picks the interface language: a language you chose with the EN / 日本語 / 中文 buttons wins (stored only in `localStorage` on your machine, key `csvfixer-lang-choice`); otherwise Japanese if the browser's preferred language starts with `ja`; otherwise English. The Japanese FAQ section stays visible in every language and the meta description is not changed by the script.

## Tab 2: JSON / table → CSV

The second tab (“JSON / table → CSV”, or open `index.html#json`) turns pasted text into a clean CSV. Nothing is uploaded; it is the same static page.

Paste one of:

- **JSON**: an object, an array of objects, or nested objects. An API wrapper with exactly one array of objects (`{"data": [...], "total": 3}`) uses that array as the rows.
- **An HTML `<table>`**: copied from a web page or admin screen. When you paste with Ctrl+V, the page uses the clipboard's HTML version if it contains a table, so merged cells are kept. Ctrl+Shift+V pastes plain text instead.
- **Cells copied from a spreadsheet** (tab-separated), or CSV / semicolon / pipe text.

Input type is auto-detected (`{`/`[` → JSON, `<table` → HTML, anything else → delimited text) and can be forced with the “Input type” menu.

Rules, kept stable so the same input always gives the same columns:

- Nested keys are joined with a dot: `{"user": {"name": "Aiko"}}` → `user.name`.
- Arrays, default: one column per item, `tags.0`, `tags.1`, `items.0.sku`. Option: keep the whole array as compact JSON text in one cell.
- Columns are in first-seen order across all rows. A row missing a key gets an empty cell.
- `null` → empty, `true`/`false` → `true`/`false`. Numbers keep their exact source text (`12345678901234567890` and `1.50` are not rounded), and object key order is kept as written. The page uses its own small JSON parser for this.
- An empty `[]` or `{}` gets an empty cell under its own key, unless other rows have values under that key.
- Invalid JSON shows the line, column, and reason (for example `trailing comma before '}'`). Single quotes, comments and trailing commas are rejected as in standard JSON.
- HTML: `rowspan` / `colspan` copy the cell text into every cell they cover. `<br>` and block tags become line breaks inside the cell; entities are decoded; `<script>`, `<style>` and `<caption>` are ignored.
- Tables and TSV: the first row is the header by default (switch off to get `column_1`, `column_2`…). Empty header names become `column_N` and repeats get `_2`, `_3`. With “Trim” on (default), cell spaces are trimmed, blank rows are removed, and trailing empty columns are dropped.

Output is comma-separated UTF-8 with CRLF line endings, quoting fields that contain quotes, commas or line breaks. The BOM setting is shared with the first tab and is on by default. You can also copy the CSV to the clipboard.

## .xlsx export (keeps leading zeros)

Both tabs have a **Download .xlsx** button next to the UTF-8 download. It writes one worksheet per file (several files, or several merged groups, come as a zip of .xlsx files), built in the page by `assets/xlsx-writer.js` (no dependencies, no network; about 9 KB unminified).

- A column whose every non-empty value is a plain number (no leading zero, at most 15 digits) is written as numbers.
- Every other column is written as text cells with the `@` (Text) number format, so `00123`, postal codes such as `0600001`, phone numbers such as `0312345678`, and long IDs keep every digit. The status line lists the columns that hold leading-zero values.
- Empty values stay empty cells. The header row is bold and frozen.
- Checked with Python (openpyxl 3.1: cell `data_type == "s"`, `number_format == "@"`) and LibreOffice Calc headless (cells read as `string`). No other spreadsheet programs were tested.
- The zip parts are stored without compression, so the .xlsx is larger than a compressed one would be.

## Folder

```
index.html
README.md
assets/style.css
assets/csv-fixer.js   # encoding, CSV, UTF-8, zip — used by the page and by tests
assets/xlsx-writer.js   # minimal .xlsx writer (text cells for leading-zero columns)
assets/table-convert.js # JSON flatten, HTML table / TSV parse → CSV — used by the page and by tests
assets/app.js         # UI for both tabs (EN / 日本語 / 中文)
assets/favicon.svg
test/test.mjs         # Node tests against the sheetstack-lite sample CSVs
```

## Tests

From this directory, with Node 18+ (no extra packages):

```bash
node test/test.mjs
```

The suite reads the real samples in `/workspace/gumroad/github-lite/samples` (or `../../gumroad/github-lite/samples` relative to this folder, or `$CSV_SAMPLES`). It checks:

- `store_us.csv` and `customers_messy.csv` → `utf-8-sig`
- `store_jp.csv` → `shift_jis`, headers `伝票番号,日付,…`, product `スマホスタンド`
- `store_cn.csv` → `gb18030`, headers `订单编号,…`, full-width `２４９`
- `store_uk.csv` → `windows-1252`, the word `Café` (`é` becomes UTF-8 `C3 A9` on download)
- UTF-8 with and without a BOM
- Merge only when headers match
- Zip packaging

And for the JSON / table tab (no sample files needed): nested JSON flattening, arrays of objects, array modes, API wrappers, exact big numbers, invalid JSON messages with line/column, empty input, HTML tables with entities / `<br>` / omitted closing tags / nested tables, rowspan and colspan, TSV pasted from a spreadsheet, quote/comma/newline escaping with a round trip, BOM on/off bytes, header de-duplication, and that every UI string exists in EN / 日本語 / 中文.

All tests must print `OK`; the script exits non-zero on the first failure.

## Deploy on GitHub Pages (free)

Do not publish until you mean to. This folder is ready to be the root of a GitHub Pages site.

1. Create a public repository (for example `csv-fixer` under the same GitHub account as sheetstack-lite).
2. Copy `index.html`, `assets/`, `README.md`, and `.nojekyll` to the default branch. You can include `test/` or leave it out.
3. GitHub → Settings → Pages → Build and deployment → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`.
4. The site will be at `https://<user>.github.io/csv-fixer/` (or `https://<user>.github.io/` if the repo is `<user>.github.io`).

No build step, no GitHub Actions, and no paid plan is required for a public repo. After it is live, add the URL to the sheetstack-lite README or the Gumroad description if you want a path back.

## Measuring use without a tracker

This page on purpose does **not** include Google Analytics, Plausible, GoatCounter, or any other third-party script.

Once it is on GitHub Pages, use:

- **GitHub repo Insights → Traffic** (free). It shows unique visitors and referrers for the Pages site, with no change to the HTML. Numbers can lag by a day and are only visible to people with repo access.
- **UTM tags on the Gumroad footer links** (already applied). Gumroad ignores a bare `ref` and only counts a visit when `utm_source`, `utm_medium`, and `utm_campaign` are all present. The links use `utm_source=csvfixer`, `utm_medium=tool`, and `utm_campaign=direct`, and they still carry `ref=csvfixer`. A short inline script (no cookie and no request off this page) reads `?ref=` on this page — articles use values such as `qiita` or `zenn3` — keeps characters in `[a-z0-9-]`, limits it to 40 characters, and writes that into `utm_campaign`. With no `ref`, the campaign stays `direct`, which is also what you get with JavaScript turned off. GitHub may ignore `ref` on the lite repo link; it is still harmless, and Traffic will show this site as a referrer if people click through.

Do not add a counter later without a clear decision: a privacy-friendly host such as GoatCounter would be a new third-party request.

## Limits

- Work happens in memory. Very large files belong in the paid toolkit, not here.
- Header names must already match before a merge. Aliases such as `伝票番号` vs `Order ID` are not renamed.
- Delimiters sniffed from the first line: comma, semicolon, tab, or pipe.
- Encoding detection is a heuristic. You can always override it.
- JSON / table tab: everything is in memory in a text box, so it is meant for pasted snippets up to a few MB, not huge exports. Only the first `<table>` is converted (the status line says how many were found). A table nested inside a cell becomes plain text in that cell. Spans are capped at 1000 and `rowspan="0"` is treated as 1. Keys that already contain a dot are not escaped, so `{"a.b": 1}` and `{"a": {"b": 1}}` both give `a.b`. Very wide arrays produce many columns; use the “Keep as JSON text” option for those. Output is always comma-separated UTF-8; Shift_JIS export is not offered. Excel may still show long digit strings in scientific notation when it opens the file; the CSV itself keeps every digit.

## License

MIT, same spirit as sheetstack-lite. Sample CSVs used in tests are fictional and live in the sheetstack-lite repository.
