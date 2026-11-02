import sys, threading, http.server, socketserver, functools, re
from playwright.sync_api import sync_playwright
ROOT="/home/claude/proto"
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.TCPServer(("127.0.0.1",0),functools.partial(Q,directory=ROOT)); PORT=srv.server_address[1]; threading.Thread(target=srv.serve_forever,daemon=True).start()
fails=[]
def ok(name,cond,detail=""):
    print(("PASS " if cond else "FAIL ")+name, detail); 
    if not cond: fails.append(name)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":900})
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html"); pg.wait_for_function("window.__ready===true")
    cx=lambda name: float(pg.locator(f'#fit-svg circle.pt[aria-label^="{name},"]').get_attribute("cx"))
    before=cx("Computer Science")
    pg.click('.seg-btn[data-x="unemp"]'); pg.wait_for_timeout(900)
    after=cx("Computer Science")
    ok("axis toggle moves points", abs(before-after)>50, f"{before:.0f}->{after:.0f}")
    ok("unemp reading text", "correlation 0.09" in pg.inner_text("#fit-reading"), pg.inner_text("#fit-reading")[:90])
    ok("aria-pressed on toggle", pg.get_attribute('.seg-btn[data-x="unemp"]',"aria-pressed")=="true")
    pg.click('.seg-btn[data-x="under"]'); pg.wait_for_timeout(900)
    # click point adds to shortlist
    pg.locator('#fit-svg circle.pt[aria-label^="Criminal Justice,"]').dispatch_event("click")
    ok("click adds major", pg.locator("#shortlist-body tr").count()==3)
    pg.locator('#fit-svg circle.pt[aria-label^="Criminal Justice,"]').dispatch_event("click")
    ok("click again removes", pg.locator("#shortlist-body tr").count()==2)
    # select adds
    pg.select_option("#major-select","Economics"); ok("select adds", pg.locator("#shortlist-body tr").count()==3)
    ok("economics linked sectors shown", "Banking & Finance" in pg.inner_text("#shortlist-body"))
    # cap at 6
    for m in ["Finance","Accounting","Physics","Biology"]: pg.select_option("#major-select",m)
    ok("cap at 6", pg.locator("#shortlist-body tr").count()==6, str(pg.locator("#shortlist-body tr").count()))
    ok("cap message", "holds 6" in pg.inner_text("#cap-msg"), pg.inner_text("#cap-msg"))
    # lines limited
    n_paths=pg.locator("#line-svg g > path[stroke-width]").count(); ok("lines <= 9 (8 + aggregate)", n_paths<=9, str(n_paths))
    pg.click("#clear-majors"); ok("clear shortlist", pg.locator("#shortlist-body tr").count()==0 and pg.locator("#shortlist-empty").is_visible())
    ok("lines reduce to aggregate only", pg.locator("#line-svg g > path[stroke-width]").count()==1)
    # sector pick -> line + ring on linked majors
    pg.locator('#bars-svg g.bar-row', has_text="Mechanical Engineering").dispatch_event("click")
    ok("picked sector adds line", pg.locator("#line-svg g > path[stroke-width]").count()==2)
    ok("rings show linked majors", pg.locator("#fit-svg circle[stroke-dasharray='3 2']").count()>=3, str(pg.locator("#fit-svg circle[stroke-dasharray='3 2']").count()))
    # keyboard on bar
    pg.locator('#bars-svg g.bar-row', has_text="Nursing").focus(); pg.keyboard.press("Enter")
    ok("keyboard pick works", pg.locator("#line-svg g > path[stroke-width]").count()==3)
    pg.click("#clear-sectors"); ok("clear sectors", pg.locator("#line-svg g > path[stroke-width]").count()==1)
    # linked toggle
    pg.select_option("#major-select","Nursing"); c1=pg.locator("#line-svg g > path[stroke-width]").count()
    pg.uncheck("#include-linked"); c2=pg.locator("#line-svg g > path[stroke-width]").count()
    ok("include-linked checkbox", c1==2 and c2==1, f"{c1},{c2}")
    pg.check("#include-linked")
    # legend isolate
    pg.click('#fit-legend button:has-text("Health")'); dim=pg.locator('#fit-svg circle.pt[style*="0.13"]').count()
    ok("legend isolates", 60<dim<73, str(dim)); pg.click('#fit-legend button:has-text("Health")')
    ok("legend resets", pg.locator('#fit-svg circle.pt[style*="0.13"]').count()==0)
    # tooltip
    pg.locator('#fit-svg circle.pt[aria-label^="Nursing,"]').hover(); ok("point tooltip", "Nursing" in pg.inner_text("#tip"))
    pg.locator('#bars-svg g.bar-row', has_text="Software Development").hover(); ok("bar tooltip", "Software Development" in pg.inner_text("#tip") and "software engineer" in pg.inner_text("#tip"))
    # numbers vs raw
    import pandas as pd
    raw=pd.read_csv(ROOT+"/data/raw/job_postings_by_sector_US.csv")
    r=raw[(raw.display_name=="Software Development")&(raw.variable=="total postings")].sort_values("date")
    last=r.iloc[-1].indeed_job_postings_index; ya=r[r.date<="2025-10-16"].iloc[-1].indeed_job_postings_index
    ok("software vs Feb2020 matches raw", f"{abs(round(last-100))}%" in pg.inner_text("#rebound-text"), f"raw {last-100:.1f}")
    ok("software past-year matches raw", f"{round((last/ya-1)*100)}%" in pg.inner_text("#rebound-text"), f"raw {(last/ya-1)*100:.1f} ya={ya}")
    print("RESULT:", pg.inner_text("#rebound-text")[:140])
    ok("no js errors", not errs, str(errs))
    pg.screenshot(path="/home/claude/shot_after.png", full_page=True)
    # mobile
    m=b.new_page(viewport={"width":390,"height":844}); m.goto(f"http://127.0.0.1:{PORT}/index.html"); m.wait_for_function("window.__ready===true")
    sw=m.evaluate("document.documentElement.scrollWidth"); ok("mobile no horizontal page scroll", sw<=392, str(sw))
    m.screenshot(path="/home/claude/shot_mobile.png", full_page=True)
    # file:// fallback
    f=b.new_page(); ferr=[]; f.on("pageerror", lambda e: ferr.append(str(e)))
    f.goto("file://"+ROOT+"/index.html"); 
    try:
        f.wait_for_function("window.__ready===true", timeout=15000); ok("file:// fallback loads", f.locator("#fit-svg circle.pt").count()==73 and f.locator("#bars-svg g.bar-row").count()==47)
    except Exception as e: ok("file:// fallback loads", False, str(e)[:100])
    b.close()
print("FAILS:", fails)
