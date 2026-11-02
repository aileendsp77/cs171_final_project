#!/usr/bin/env python3
"""
CS171 Milestone 8 data pipeline.

Raw files (data/raw/)  ->  cleaned, validated files (data/processed/)

Sources
  [NYFed]   New York Fed, "The Labor Market for Recent College Graduates",
            outcomes-by-major table (2024 data, released Feb 2026)
            college-labor-outcomes-by-major-data.csv
  [Indeed]  Indeed Hiring Lab Job Postings Index
            github.com/hiring-lab/job_postings_tracker (US/ folder)
            - aggregate_job_postings_US.csv
            - job_postings_by_sector_US.csv
            - state_job_postings_us.csv
  [Atlas]   us-atlas states-10m.json (state names + FIPS ids for the map draft)

Run:  python3 pipeline/fetch_raw.py   (optional: re-downloads Indeed files)
      python3 pipeline/build_data.py
"""
import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"
OUT.mkdir(parents=True, exist_ok=True)

report = {"checks": [], "notes": []}


def check(name, ok, detail=""):
    report["checks"].append({"check": name, "passed": bool(ok), "detail": detail})
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name} {detail}")
    if not ok:
        sys.exit(f"Validation failed: {name}")


# ---------------------------------------------------------------------------
# 1. NY Fed outcomes by major
# ---------------------------------------------------------------------------
FIELD_GROUPS = {
    "Engineering & Computing": [
        "Computer Science", "Information Systems & Management", "General Engineering",
        "Aerospace Engineering", "Chemical Engineering", "Civil Engineering",
        "Computer Engineering", "Electrical Engineering", "Industrial Engineering",
        "Mechanical Engineering", "Miscellaneous Engineering", "Engineering Technologies",
        "Miscellaneous Technologies", "Construction Services", "Architecture",
    ],
    "Sciences & Math": [
        "Mathematics", "Physics", "Chemistry", "Biology", "Biochemistry",
        "Miscellaneous Biological Science", "Earth Sciences", "Miscellaneous Physical Sciences",
        "Agriculture", "Animal and Plant Sciences", "Environmental Studies",
    ],
    "Health": [
        "Nursing", "Pharmacy", "Health Services", "Medical Technicians",
        "Treatment Therapy", "Nutrition Sciences",
    ],
    "Business": [
        "General Business", "Accounting", "Business Management", "Business Analytics",
        "Marketing", "Finance", "Advertising and Public Relations", "Leisure and Hospitality",
    ],
    "Education": [
        "General Education", "Early Childhood Education", "Elementary Education",
        "Secondary Education", "Special Education", "Miscellaneous Education",
    ],
    "Social Sciences & Policy": [
        "Psychology", "Sociology", "Economics", "Political Science", "Anthropology",
        "Geography", "General Social Sciences", "Criminal Justice", "Public Policy and Law",
        "Social Services", "International Affairs", "Ethnic Studies",
    ],
    "Arts & Humanities": [
        "English Language", "History", "Philosophy", "Theology and Religion",
        "Foreign Language", "Liberal Arts", "Interdisciplinary Studies", "Art History",
        "Fine Arts", "Performing Arts", "Commercial Art & Graphic Design",
        "Communications", "Journalism", "Mass Media", "Family and Consumer Sciences",
    ],
}
MAJOR_TO_GROUP = {m: g for g, ms in FIELD_GROUPS.items() for m in ms}

# Editorial crosswalk: major -> Indeed occupational sectors (our own judgment from
# sector names + Indeed's sector-job-title-examples.csv; NOT a measured flow).
CROSSWALK = {
    "Agriculture": [], "Animal and Plant Sciences": ["Scientific Research & Development"],
    "Environmental Studies": ["Scientific Research & Development"],
    "Architecture": ["Architecture", "Civil Engineering"],
    "Ethnic Studies": ["Community & Social Service", "Social Science"],
    "Communications": ["Media & Communications", "Marketing"],
    "Journalism": ["Media & Communications"],
    "Mass Media": ["Media & Communications", "Arts & Entertainment"],
    "Advertising and Public Relations": ["Marketing", "Media & Communications"],
    "Information Systems & Management": ["IT Systems & Solutions", "IT Infrastructure, Operations & Support"],
    "Computer Science": ["Software Development", "Data & Analytics", "IT Systems & Solutions"],
    "General Education": ["Education & Instruction"],
    "Early Childhood Education": ["Childcare", "Education & Instruction"],
    "Elementary Education": ["Education & Instruction"],
    "Secondary Education": ["Education & Instruction"],
    "Special Education": ["Education & Instruction"],
    "Miscellaneous Education": ["Education & Instruction"],
    "General Engineering": ["Industrial Engineering", "Mechanical Engineering"],
    "Aerospace Engineering": ["Mechanical Engineering", "Aviation"],
    "Chemical Engineering": ["Scientific Research & Development", "Production & Manufacturing"],
    "Civil Engineering": ["Civil Engineering", "Construction"],
    "Computer Engineering": ["Software Development", "Electrical Engineering"],
    "Electrical Engineering": ["Electrical Engineering"],
    "Industrial Engineering": ["Industrial Engineering"],
    "Mechanical Engineering": ["Mechanical Engineering"],
    "Miscellaneous Engineering": ["Industrial Engineering", "Mechanical Engineering", "Electrical Engineering"],
    "Foreign Language": [], "Family and Consumer Sciences": ["Community & Social Service"],
    "English Language": ["Media & Communications", "Marketing"], "Liberal Arts": [],
    "Biology": ["Scientific Research & Development", "Medical Technician"],
    "Biochemistry": ["Scientific Research & Development"],
    "Miscellaneous Biological Science": ["Scientific Research & Development"],
    "Mathematics": ["Data & Analytics", "Scientific Research & Development"],
    "Interdisciplinary Studies": [], "Nutrition Sciences": [],
    "Leisure and Hospitality": ["Hospitality & Tourism", "Food Preparation & Service"],
    "Philosophy": [], "Theology and Religion": ["Community & Social Service"],
    "Chemistry": ["Scientific Research & Development"],
    "Earth Sciences": ["Scientific Research & Development"],
    "Physics": ["Scientific Research & Development"],
    "Miscellaneous Physical Sciences": ["Scientific Research & Development"],
    "Psychology": ["Community & Social Service", "Therapy"],
    "Criminal Justice": ["Security & Public Safety", "Legal"],
    "Public Policy and Law": ["Legal", "Community & Social Service"],
    "Social Services": ["Community & Social Service"],
    "Anthropology": ["Social Science"], "Economics": ["Banking & Finance", "Data & Analytics"],
    "Geography": ["Social Science"], "Political Science": ["Legal", "Social Science"],
    "Sociology": ["Social Science", "Community & Social Service"],
    "General Social Sciences": ["Social Science"], "Construction Services": ["Construction"],
    "Art History": ["Arts & Entertainment"], "Fine Arts": ["Arts & Entertainment"],
    "Performing Arts": ["Arts & Entertainment"],
    "Commercial Art & Graphic Design": ["Arts & Entertainment", "Marketing"],
    "Health Services": ["Medical Information", "Personal Care & Home Health"],
    "Medical Technicians": ["Medical Technician"], "Nursing": ["Nursing"],
    "Pharmacy": ["Pharmacy"], "Treatment Therapy": ["Therapy"],
    "General Business": ["Management", "Sales"], "Accounting": ["Accounting"],
    "Business Management": ["Management", "Project Management"],
    "Business Analytics": ["Data & Analytics"], "Marketing": ["Marketing", "Sales"],
    "Finance": ["Banking & Finance"], "International Affairs": [], "History": [],
    "Engineering Technologies": ["Installation & Maintenance", "Industrial Engineering"],
    "Miscellaneous Technologies": [],
}

m = pd.read_csv(RAW / "nyfed_outcomes_by_major_2024.csv")
m.columns = ["major", "unemployment_rate", "underemployment_rate",
             "wage_early_career", "wage_mid_career", "grad_degree_share"]
check("NYFed: no missing values", m.isna().sum().sum() == 0)
check("NYFed: unique major names", not m.major.duplicated().any())
overall = m[m.major == "Overall"].iloc[0].to_dict()
m = m[m.major != "Overall"].copy()
check("NYFed: 73 majors (+ Overall row)", len(m) == 73, f"got {len(m)}")
for col in ["unemployment_rate", "underemployment_rate", "grad_degree_share"]:
    check(f"NYFed: {col} within 0-100", m[col].between(0, 100).all())
check("NYFed: wages positive, mid >= early for all majors",
      ((m.wage_early_career > 0) & (m.wage_mid_career >= m.wage_early_career)).all())
check("NYFed: every major has a field group", m.major.isin(MAJOR_TO_GROUP).all(),
      str(sorted(set(m.major) - set(MAJOR_TO_GROUP))))
check("NYFed: field-group list has no stray names", set(MAJOR_TO_GROUP) == set(m.major))
check("NYFed: crosswalk covers every major", set(CROSSWALK) == set(m.major))
m["field_group"] = m.major.map(MAJOR_TO_GROUP)
m["underemp_vs_overall_pts"] = (m.underemployment_rate - overall["underemployment_rate"]).round(3)
m["unemp_vs_overall_pts"] = (m.unemployment_rate - overall["unemployment_rate"]).round(3)
m = m.sort_values("major").reset_index(drop=True)
m.to_csv(OUT / "majors.csv", index=False)

# ---------------------------------------------------------------------------
# 2. Indeed sector postings
# ---------------------------------------------------------------------------
s = pd.read_csv(RAW / "job_postings_by_sector_US.csv", parse_dates=["date"])
check("Indeed sector: no missing values", s.isna().sum().sum() == 0)
check("Indeed sector: no duplicate (date, sector, variable)",
      not s.duplicated(["date", "display_name", "variable"]).any())
check("Indeed sector: country is US only", (s.jobcountry == "US").all())
s = s[s.variable == "total postings"].copy()
n_sectors = s.display_name.nunique()
check("Indeed sector: 47 sectors", n_sectors == 47, f"got {n_sectors}")
last = s.date.max()
per_sector = s.groupby("display_name").date.agg(["min", "max", "count"])
check("Indeed sector: every sector spans the same dates",
      (per_sector["max"] == last).all() and per_sector["count"].nunique() == 1)
check("Indeed sector: indexes positive and below 500 (spring-2020 lows near 30 are real)", s.indeed_job_postings_index.between(1, 500).all(),
      f"min {s.indeed_job_postings_index.min()} max {s.indeed_job_postings_index.max()}")
check("Indeed sector: baseline day equals 100",
      (s[s.date == "2020-02-01"].indeed_job_postings_index == 100).all())
sector_names = set(s.display_name)
bad = {mj: [x for x in v if x not in sector_names] for mj, v in CROSSWALK.items()}
bad = {k: v for k, v in bad.items() if v}
check("Crosswalk: every mapped sector exists in Indeed data", not bad, str(bad))

wide = s.pivot(index="date", columns="display_name", values="indeed_job_postings_index")

# Aggregate (all US postings, seasonally adjusted)
a = pd.read_csv(RAW / "aggregate_job_postings_US.csv", parse_dates=["date"])
a = a[a.variable == "total postings"].set_index("date").indeed_job_postings_index_SA
check("Indeed aggregate: daily with no gaps", a.index.to_series().diff().dt.days.dropna().max() == 1)
check("Indeed aggregate: ends on same date as sectors", a.index.max() == last)
wide["All US postings"] = a

# Weekly sample anchored on the latest date (keeps files small, always includes latest day)
weekly_dates = pd.date_range(end=last, start=wide.index.min(), freq="7D")
weekly_dates = weekly_dates.union(pd.DatetimeIndex([pd.Timestamp("2020-02-01")]))
ts = wide.loc[wide.index.intersection(weekly_dates)].round(2)
ts.index.name = "date"
ts.columns.name = None
ts_long = ts.reset_index().melt(id_vars="date", var_name="sector", value_name="postings_index")
ts_long["date"] = ts_long.date.dt.strftime("%Y-%m-%d")
ts_long.to_csv(OUT / "sector_timeseries_weekly.csv", index=False)

def at(d):
    return wide.loc[wide.index <= pd.Timestamp(d)].iloc[-1]

latest = wide.loc[last]
year_ago = at(last - pd.DateOffset(years=1))
peak = wide.loc["2021-06-01":].max()
peak_date = wide.loc["2021-06-01":].idxmax()
sec = pd.DataFrame({
    "sector": latest.index,
    "index_latest": latest.values.round(2),
    "change_vs_feb2020_pct": (latest.values - 100).round(2),
    "index_year_ago": year_ago.values.round(2),
    "change_past_year_pct": ((latest / year_ago - 1) * 100).values.round(2),
    "index_peak_since_2021": peak.values.round(2),
    "peak_date": peak_date.dt.strftime("%Y-%m-%d").values,
})
ex = pd.read_csv(RAW / "indeed_sector_job_title_examples.csv")
ex.columns = ["sector", "example_titles"]
check("Indeed sector titles: one row per sector name", not ex.sector.duplicated().any())
missing_ex = sorted(sector_names - set(ex.sector))
legacy_ex = sorted(set(ex.sector) - sector_names)
report["notes"].append(f"Indeed's sector-job-title-examples.csv is out of date vs the current sector list: "
                       f"{len(missing_ex)} current sectors have no example titles ({missing_ex}); "
                       f"{len(legacy_ex)} example rows use retired sector names ({legacy_ex}). "
                       "We show example titles only where names match.")
sec = sec.merge(ex, on="sector", how="left")
sec["example_titles"] = sec.example_titles.fillna("")
sec = sec.sort_values("change_vs_feb2020_pct", ascending=False).reset_index(drop=True)
sec.to_csv(OUT / "sector_latest.csv", index=False)

# ---------------------------------------------------------------------------
# 3. Indeed state postings (+ map ids) -- used by the state-map draft design
# ---------------------------------------------------------------------------
st = pd.read_csv(RAW / "state_job_postings_us.csv", parse_dates=["date"])
check("Indeed state: no missing values", st.isna().sum().sum() == 0)
check("Indeed state: 50 states + DC", st.state.nunique() == 51)
check("Indeed state: latest date matches sectors", st.date.max() == last)
atlas = json.loads((RAW / "us-states-10m.json").read_text())
names = {g["id"]: g["properties"]["name"] for g in atlas["objects"]["states"]["geometries"]}
ABBR = {"AL": "01", "AK": "02", "AZ": "04", "AR": "05", "CA": "06", "CO": "08", "CT": "09", "DE": "10",
        "DC": "11", "FL": "12", "GA": "13", "HI": "15", "ID": "16", "IL": "17", "IN": "18", "IA": "19",
        "KS": "20", "KY": "21", "LA": "22", "ME": "23", "MD": "24", "MA": "25", "MI": "26", "MN": "27",
        "MS": "28", "MO": "29", "MT": "30", "NE": "31", "NV": "32", "NH": "33", "NJ": "34", "NM": "35",
        "NY": "36", "NC": "37", "ND": "38", "OH": "39", "OK": "40", "OR": "41", "PA": "42", "RI": "44",
        "SC": "45", "SD": "46", "TN": "47", "TX": "48", "UT": "49", "VT": "50", "VA": "51", "WA": "53",
        "WV": "54", "WI": "55", "WY": "56"}
check("Atlas: every state abbreviation resolves to a map id",
      set(st.state.str.upper()) == set(ABBR), str(set(st.state.str.upper()) ^ set(ABBR)))
stl = st[st.date == last].copy()
stl["abbr"] = stl.state.str.upper()
stl["fips"] = stl.abbr.map(ABBR)
stl["name"] = stl.fips.map(names)
check("Atlas: every state has a name", stl.name.notna().all())
stl = stl.rename(columns={"indeed_job_postings_index": "index_latest"})
stl["change_vs_feb2020_pct"] = (stl.index_latest - 100).round(2)
stl[["abbr", "name", "fips", "index_latest", "change_vs_feb2020_pct"]].sort_values(
    "index_latest", ascending=False).to_csv(OUT / "state_latest.csv", index=False)

# Weekly state time series on the SAME sampled dates as the sector series, so the
# map's date slider and the national benchmark line share one x-axis. Feb 2020 = 100.
st_wide = st.pivot(index="date", columns="state", values="indeed_job_postings_index")
st_ts = st_wide.loc[st_wide.index.intersection(ts.index)].round(2)
st_ts.index.name = "date"
st_ts.columns.name = None
check("Indeed state weekly: shares the sector series' sample dates", list(st_ts.index) == list(ts.index))
check("Indeed state weekly: baseline day equals 100", (st_ts.loc["2020-02-01"] == 100).all())
st_ts_long = st_ts.reset_index().melt(id_vars="date", var_name="abbr", value_name="postings_index")
st_ts_long["abbr"] = st_ts_long.abbr.str.upper()
check("Indeed state weekly: 50 states + DC each present", st_ts_long.abbr.nunique() == 51)
st_ts_long["date"] = st_ts_long.date.dt.strftime("%Y-%m-%d")
st_ts_long.to_csv(OUT / "state_timeseries_weekly.csv", index=False)

# ---------------------------------------------------------------------------
# 4. Crosswalk, KPIs, metadata, and a JS bundle for file:// use
# ---------------------------------------------------------------------------
(OUT / "major_sector_crosswalk.json").write_text(json.dumps(CROSSWALK, indent=1))

corr_wage_under = m.wage_early_career.corr(m.underemployment_rate)
corr_wage_unemp = m.wage_early_career.corr(m.unemployment_rate)
meta = {
    "indeed_latest_date": last.strftime("%Y-%m-%d"),
    "indeed_baseline": "2020-02-01 = 100 (seasonally adjusted, 7-day trailing average)",
    "nyfed_major_year": 2024,
    "nyfed_major_release": "February 4, 2026",
    "nyfed_overall": {k: (float(v) if k != "major" else v) for k, v in overall.items()},
    "headline_2026Q2": {"unemployment_pct": 5.6, "underemployment_pct": 42,
                        "note": "approximate published rates, NY Fed 2026:Q2 highlights"},
    "corr_wage_vs_underemployment": round(float(corr_wage_under), 3),
    "corr_wage_vs_unemployment": round(float(corr_wage_unemp), 3),
    "senior_share_software_growth_pct": 71,
    "senior_share_source": "Indeed Hiring Lab, 'AI and Job Postings: From Destruction to Creation?', July 8, 2026 (May 2025-May 2026, US software development)",
    "field_groups": list(FIELD_GROUPS),
}
(OUT / "meta.json").write_text(json.dumps(meta, indent=1))

bundle = {
    "majors": json.loads(m.to_json(orient="records")),
    "sectors": json.loads(sec.to_json(orient="records")),
    "timeseries": ts_long.to_dict(orient="records"),
    "states": json.loads(stl[["abbr", "name", "fips", "index_latest", "change_vs_feb2020_pct"]].to_json(orient="records")),
    "state_timeseries": st_ts_long.to_dict(orient="records"),
    "us_topo": json.loads((RAW / "us-states-10m.json").read_text()),
    "crosswalk": CROSSWALK,
    "meta": meta,
}
(OUT / "data_bundle.js").write_text("window.__CS171_DATA = " + json.dumps(bundle, separators=(",", ":")) + ";\n")

report["notes"] += [
    "Indeed indexes measure change in the number of postings since 2020-02-01; they are not counts and not entry-level specific.",
    "NY Fed major table is one annual snapshot (2024), not a time series.",
    "Major-to-sector crosswalk is an editorial judgment, not measured data.",
]
report["row_counts"] = {"majors": len(m), "sectors": len(sec), "timeseries_rows": len(ts_long),
                        "states": len(stl), "state_timeseries_rows": len(st_ts_long)}
(OUT / "data_quality_report.json").write_text(json.dumps(report, indent=1))
print("\nWrote:", *sorted(p.name for p in OUT.iterdir()), sep="\n  ")
