# First Job Studio — install and edit

This is a complete copy of the uploaded project, with a local-only redesign. Nothing has been pushed to GitHub. Existing source snapshots and the original D3 chart interactions are retained.

## Preview safely first
1. Extract this ZIP. In VS Code choose File → Open Folder → first-job-studio.
2. Terminal → New Terminal. Run:

    python3 -m http.server 8003

3. Open http://localhost:8003. Leave the terminal running. Save edits and hard-refresh Chrome with Cmd+Shift+R.

This extracted ZIP is not a Git checkout. Use your original Git-connected folder when you are ready to commit.

## Apply to your Git-connected project
First save your work. In your existing project terminal run `git status`. If clean, run `git switch main`, then `git pull --ff-only origin main`, then `git switch -c aileen/first-job-studio`. If the working tree is not clean or pull fails, resolve that before copying files.

Copy these six files from this package into the SAME relative locations in your original folder:

- index.html — REPLACE
- css/style.css — REPLACE
- js/main.js — REPLACE
- js/studio.js — ADD
- pipeline/studio_data.py — ADD
- SETUP.md — ADD

Do not replace your entire original folder or delete its .git directory. Do not replace other files teammates have edited since the uploaded ZIP. These changes were based on snapshot 9c8b23b601458fb42609a4f3e9000aa749390685; if main has changed further, compare and merge index.html, css/style.css, and js/main.js instead of overwriting them.

Run the server from your original folder to preview the installed changes. When satisfied:

    git add index.html css/style.css js/main.js js/studio.js pipeline/studio_data.py SETUP.md
    git commit -m "Add illustrated first-job explorer and accessible data views"
    git push -u origin aileen/first-job-studio

Open a pull request on GitHub. Include data/raw and data/processed/extras.json in your commit too if you add the data below.

## Add real historical data
The original major, demand, shortlist, and map views work immediately. The historical view is deliberately empty until you download real observations:

    python3 pipeline/studio_data.py --fetch-history

The script uses only Python's standard library. It validates headers, dates, rates, and duplicates and preserves the downloaded CSV. It does not silently substitute another series if the upstream schema differs.

If automatic downloading fails, download the unemployment CSV from the New York Fed's Labor Market for Recent College Graduates page, then run:

    python3 pipeline/studio_data.py --history-file /full/path/to/downloaded.csv

If the source changes its column names, the error shows those names. Update the date/rate column detection only after checking the source definition. Refresh the site afterward.

## Add real state price data
Source: https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area

Download/export state Regional Price Parities (RPP), **all items**, for one common reference year. Prepare a CSV with exactly these column names:

    state,rpp,year

Use actual BEA observations, one state per row. Do not enter dollar amounts or percent changes: an RPP of 100 means the U.S. average price level. Exclude national and regional aggregate rows. A subset of states can be explored, but include all 50 states and DC for a complete state comparison. Preserve the original BEA download alongside the import for provenance.

    python3 pipeline/studio_data.py --rpp-file /full/path/to/bea_state_prices.csv

The script validates numeric values, positive indexes, duplicate states, and a common year, and preserves the input. It does not authenticate that manually supplied values came from BEA; check your export carefully. The salary slider now updates both state comparisons. This is a hypothetical purchasing-power comparison, not take-home pay, a personal budget, or estimated state earnings by major.

## What changed
- Five original line-drawn SVG navigation objects with visible text labels.
- Cream, lilac, peach, mint, and rose surfaces with dark readable text.
- Compact six-chapter demand controller replacing the long scroll-triggered sequence.
- Existing D3 scatterplot, linked major shortlist, time series, and map preserved.
- Searchable/sortable major data table with exact values and denominator explanations.
- Optional historical line chart plus exact-value table.
- Optional two-state RPP purchasing-power comparison and salary slider.
- Explicit missing-data messages rather than fabricated data.

## Where to edit
- index.html: section order, explanations, labels, SVG drawings, source notes.
- css/style.css: existing base styles, followed by Studio overrides at the bottom. Adjust palette tokens, spacing, cards, and responsive rules there.
- js/main.js: original D3 charts and linked selections; initScrolly now creates chapter buttons.
- js/studio.js: major table/search/sort, price comparison, historical chart, setup messages.
- pipeline/studio_data.py: new-data imports and validation.
- pipeline/build_data.py and fetch_raw.py: original pipeline, unchanged.

## Scope and limitations
The BLS occupation/career-door explorer remains future work: no BLS dataset or validated occupation-to-major mapping is included. The BEA and historical views require the real-data setup above. Original NY Fed/Indeed data years and editorial major-sector links remain explicitly distinguished. The palette softens surfaces without recoloring all existing D3 marks. No data or code is automatically synced to your Mac or GitHub.

Validation: JavaScript syntax checks, Python compilation, internal HTML assets/anchors, major-table source fields, and import validation checked. Live upstream downloading and visual/browser interaction QA were not completed in this environment. Before merging, test the six demand buttons, major shortlist, map/date slider, mobile layout, keyboard focus, and both optional data views after importing.
