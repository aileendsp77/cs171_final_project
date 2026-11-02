# CS171 Milestone 8 - Prototype V1
Finding a first job in an uneven labor market (Aileen Pineda, Avery Kim, Hui Tian Huang)

## Run it
Open `index.html` directly, or for the cleanest setup run `python3 -m http.server` in this folder and visit http://localhost:8000.
(Opened from disk, the page falls back to `data/processed/data_bundle.js`.)

## Contents
- `index.html`, `css/style.css`, `js/main.js` - website; D3 v7 is in `lib/` (no internet needed)
- `data/raw/` - source files exactly as downloaded (NY Fed outcomes by major 2024; Indeed Hiring Lab sector, state and aggregate postings; US map shapes)
- `data/processed/` - cleaned output of the pipeline, plus `data_quality_report.json`
- `pipeline/build_data.py` - cleaning, derivation and 26 validation checks; `pipeline/fetch_raw.py` re-downloads the Indeed files
- `pipeline/test_site_playwright.py` - browser test used during development (needs Playwright; adjust ROOT path)
- `CS171_Process_Book_M8.pdf` - process book, Milestones 1-8

## Rebuild the data
    python3 pipeline/fetch_raw.py   # optional
    python3 pipeline/build_data.py

## Sources
Federal Reserve Bank of New York, The Labor Market for Recent College Graduates (outcomes by major, 2024 data, released Feb 2026; 2026 Q2 headline rates).
Indeed Hiring Lab Job Postings Index, github.com/hiring-lab/job_postings_tracker.
Indeed Hiring Lab, "AI and Job Postings: From Destruction to Creation?", July 8, 2026 (71% senior share).
Major-to-sector links are an editorial judgment by the team, not measured data.
