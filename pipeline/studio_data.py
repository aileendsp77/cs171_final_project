"""Add verified source data to the Studio without changing the original pipeline.
Python standard library only. Never substitutes sample values on a download error.
"""
import argparse,csv,datetime,io,json,math,re,urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'data/processed/extras.json'
URL='https://www.newyorkfed.org/medialibrary/research/interactives/data/college-labor-market/college-labor-unemployment-data.csv'
def number(x):
    v=float(str(x).strip().replace(',','').replace('%',''))
    if not math.isfinite(v): raise ValueError('Nonfinite number')
    return v
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--fetch-history',action='store_true')
    ap.add_argument('--history-file',type=Path,help='NY Fed unemployment CSV, if downloaded manually')
    ap.add_argument('--rpp-file',type=Path,help='CSV transcribed/exported from BEA, columns state,rpp,year')
    a=ap.parse_args(); data=json.loads(OUT.read_text()) if OUT.exists() else {}
    if a.fetch_history or a.history_file:
        text=a.history_file.read_text(encoding='utf-8-sig') if a.history_file else urllib.request.urlopen(URL,timeout=45).read().decode('utf-8-sig')
        reader=csv.DictReader(io.StringIO(text)); headers=reader.fieldnames or []
        date_col=next((c for c in headers if c.lower().strip()=='date'),None)
        rate_col=next((c for c in headers if 'recent' in c.lower() and 'grad' in c.lower() and 'non' not in c.lower()),None)
        if not date_col or not rate_col: raise ValueError(f'Unrecognized NY Fed columns: {headers}. No file changed.')
        rows=[]
        for row in reader:
            if not row.get(rate_col,'').strip():continue
            s=row[date_col].strip(); dt=None
            for fmt in ('%m/%d/%Y','%Y-%m-%d','%m/%Y','%Y-%m'):
                try:dt=datetime.datetime.strptime(s,fmt).date();break
                except ValueError:pass
            if dt is None:raise ValueError('Unrecognized date: '+s)
            v=number(row[rate_col])
            if not 0<=v<=100:raise ValueError('Rate outside 0–100')
            rows.append({'date':dt.isoformat(),'rate':v})
        if not rows or len({r['date'] for r in rows})!=len(rows):raise ValueError('Empty or duplicate history')
        data.update(history=rows,history_source=URL,history_retrieved=datetime.date.today().isoformat())
        raw=ROOT/'data/raw/nyfed_unemployment_history.csv';raw.write_text(text)
        print(f'Validated {len(rows)} historical observations; selected column {rate_col}.')
    if a.rpp_file:
        rows=list(csv.DictReader(a.rpp_file.open(encoding='utf-8-sig')))
        if not rows or not {'state','rpp','year'}<=rows[0].keys():raise ValueError('BEA input requires state,rpp,year columns')
        years={r['year'] for r in rows}
        if len(years)!=1:raise ValueError('Use one common reference year')
        output=[{'state':r['state'].strip(),'rpp':number(r['rpp'])} for r in rows]
        if len({r['state'] for r in output})!=len(output) or any(r['rpp']<=0 for r in output):raise ValueError('Duplicate state or nonpositive RPP')
        data.update(rpp=sorted(output,key=lambda d:d['state']),rpp_year=years.pop(),rpp_source='https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area')
        (ROOT/'data/raw/bea_rpp_import.csv').write_bytes(a.rpp_file.read_bytes())
        print(f'Validated {len(output)} state price observations.')
    OUT.write_text(json.dumps(data,indent=2)+'\n'); print('Saved',OUT)
if __name__=='__main__':main()
