#!/usr/bin/env python3
"""Re-download the Indeed Hiring Lab files (the 'scraping' step; public CSVs on GitHub, no HTML scraping needed).
The NY Fed outcomes-by-major CSV is public at:
https://www.newyorkfed.org/medialibrary/research/interactives/data/college-labor-market/college-labor-outcomes-by-major-data.csv
(download it into data/raw/nyfed_outcomes_by_major_2024.csv; it is already included in this package)."""
import urllib.request
from pathlib import Path
BASE = "https://raw.githubusercontent.com/hiring-lab/job_postings_tracker/master/"
FILES = {"US/aggregate_job_postings_US.csv": "aggregate_job_postings_US.csv",
         "US/job_postings_by_sector_US.csv": "job_postings_by_sector_US.csv",
         "US/state_job_postings_us.csv": "state_job_postings_us.csv",
         "sector-job-title-examples.csv": "indeed_sector_job_title_examples.csv"}
raw = Path(__file__).resolve().parent.parent / "data" / "raw"
for src, dst in FILES.items():
    print("downloading", src)
    urllib.request.urlretrieve(BASE + src, raw / dst)
print("done")
