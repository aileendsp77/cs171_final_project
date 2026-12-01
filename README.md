# The Uneven Market for a First Job


By Aileen Pineda, Avery Kim, and Hui Tian Huang.

## Summary

Every few months a headline gives 1 number for "the graduate job market." That number hides more than it shows. Hiring has rebounded in some occupation sectors and stalled in others. A state can grow fast and still post fewer jobs than a bigger state that shrank. Two majors with the same unemployment rate can lead completely different working lives once you ask whether the job actually uses the degree.

The site walks a reader (realistically, a college student or recent grad) through that unevenness one step at a time, and ends somewhere useful, with a shortlist of majors they can compare side by side, against both graduate outcomes and the hiring in the sectors each major tends to feed into.

Two numbers anchor the whole thing, and the opening screen is built around the fact that you can't add them together:

- **~5.6% unemployed** — of recent grads *in the labor force*, the share out of work.
- **~42% underemployed** — of recent grads *who have a job*, the share working in roles that typically don't require a degree.

They tell different stories.

## What's in it

The page is a single scrolled narrative of eight screens:

1. **Cover** — the two headline rates, each as a 100-dot pictogram, with the "can't add these" framing.
2. **Hiring by field** — a six-step scrolly story. Each of ~47 Indeed occupation sectors is a dot placed by how its job postings have changed since February 2020. The steps build from "there is no single market" → winners vs. losers → why the national average misleads → the extremes → the different *paths* sectors took over time → the handful of sectors that actually matter for a given major. There's also a standalone **Explore every sector** view (snapshot + over-time line chart) for readers who'd rather poke around themselves.
3. **Hiring by place** — a U.S. map of the same postings measure by state, with a flat **choropleth** and a **3D hex-column** view (each state a column whose height is its postings index). A date slider with play/speed controls animates the recovery from Feb 2020; click states to compare their trend lines against the national benchmark.
4. **Graduate unemployment, 1990 → now** — a different measure entirely: the *share of recent grads out of work* over time, not postings. Included precisely because it can move apart from the postings data.
5. **Degree fit** — a scatter of 73 majors: early-career median wage against either underemployment ("using your degree") or unemployment ("finding any job"), toggleable, colored by field, searchable, with an all-majors benchmark.
6. **Shortlist** — the payoff. Add majors (from the scatter or a dropdown) and compare them on degree fit, pay, and the hiring in their linked sectors, each bar measured against the all-majors average.
7. **Living costs** — a hypothetical-salary slider translated into purchasing power by state using BEA Regional Price Parities. Context for "where a salary goes," not a personal budget.
8. **Data notes** — sources, definitions, and the honest caveats (see below).

Light and dark mode via the toggle in the top bar.

## Running it

To localhost, run:

```bash
python3 -m http.server
# then open http://localhost:8000
```

You can also open `index.html` straight from disk; it falls back to the pre-baked `data/processed/data_bundle.js` so the charts still load without a server.

## How it's put together

```
index.html              the whole narrative; sections are the eight screens
css/style.css           all styling, including the light/dark themes
js/
  main.js               the big one: degree-fit scatter, sector explorer, map,
                        history, shortlist, living-costs — the core D3 views
  story.js              the six-step "Hiring by field" scrollytelling
  hiring.js             the live sector ticker and small hiring charts
  map3d.js              the Three.js 3D hex-column state map
  studio.js             shared layout / scroll / screen-counter plumbing
  theme.js              light/dark toggle (loaded in <head> to avoid a flash)
lib/                     D3 v7, topojson-client, three.min.js (vendored)
data/
  raw/                  source files exactly as downloaded
  processed/            cleaned pipeline output + data_bundle.js + QA report
pipeline/
  fetch_raw.py          re-downloads the Indeed files
  build_data.py         cleans, derives, and runs 29 validation checks
  studio_data.py        helper data prep
  test_site_playwright.py  browser smoke test used during development
```

## The data

Three sources, deliberately kept as separate series:

- **Graduate outcomes by major** — Federal Reserve Bank of New York, *The Labor Market for Recent College Graduates* (outcomes-by-major table; 2024 data, released February 4, 2026). 73 majors; recent grads aged 22–27; early-career wages are medians for full-time workers holding a bachelor's only. A single annual snapshot, not a time series.
- **Job postings** — Indeed Hiring Lab Job Postings Index (`hiring-lab/job_postings_tracker`): percent change in seasonally adjusted postings since February 1, 2020 (= 100), seven-day trailing average, by sector and by state. Latest observation in this build: **October 16, 2026**.
- **Cost of living** — BEA Regional Price Parities, all items, U.S. average = 100.

### Rebuilding it

```bash
python3 pipeline/fetch_raw.py    # optional: re-pull the Indeed CSVs
python3 pipeline/build_data.py   # clean, derive, validate (exits on any failed check)
```

`build_data.py` turns everything in `data/raw/` into the cleaned files in `data/processed/` and writes `data_quality_report.json` alongside them. It refuses to finish if any of its 29 validation checks fail, so a successful run is also a guarantee the charts are reading sane numbers.

## Limitationss

These are the things we'd want a reader to know before quoting anything off the page:

- **Postings ≠ entry-level hiring.** The Indeed index counts all experience levels, so it's broader hiring *context*, not a direct measure of jobs open to new grads.
- **Growth ≠ volume.** A small state growing fast can still post far fewer total jobs than a large state that shrank. Color/height shows *change*, not count.
- **The major → sector links are editorial.** We mapped majors to Indeed occupation sectors by hand, from sector names and example job titles. It shows where a graduate *might* look, not where graduates actually end up.
- **Two rates, two denominators.** Unemployment is a share of the labor force; underemployment is a share of the employed. They aren't additive and shouldn't be summed.
- **State vs. sector series are independent.** The map doesn't break postings down by industry within a state.
- **Indeed revises history,** so numbers here can differ slightly from older Indeed articles.

## Sources

- Federal Reserve Bank of New York — [The Labor Market for Recent College Graduates](https://www.newyorkfed.org/research/college-labor-market) (American Community Survey via IPUMS).
- Indeed Hiring Lab — [Job Postings Tracker](https://github.com/hiring-lab/job_postings_tracker); and "AI and Job Postings: From Destruction to Creation?" (July 8, 2026).
- U.S. Bureau of Economic Analysis — [Regional Price Parities](https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area).


