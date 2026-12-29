import subprocess, time, os, json, urllib.request
from playwright.sync_api import sync_playwright
ELECTRON = "/home/claude/gazeassist/desktop/node_modules/electron/dist/electron"
env = dict(os.environ, GA_BROKER="127.0.0.1:9000", ELECTRON_DISABLE_SECURITY_WARNINGS="1")
proc = subprocess.Popen(["xvfb-run","-a","-s","-screen 0 1280x800x24", ELECTRON, "/home/claude/gazeassist/desktop", "--no-sandbox", "--user-data-dir=/tmp/ga-ud", "--remote-debugging-port=9333"],
                        env=env, stdout=open("/tmp/electron.log","w"), stderr=subprocess.STDOUT)
try:
    for i in range(40):
        try: urllib.request.urlopen("http://127.0.0.1:9333/json/version", timeout=1); break
        except Exception: time.sleep(1)
    with sync_playwright() as p:
        cdp = p.chromium.connect_over_cdp("http://127.0.0.1:9333")
        ctx = cdp.contexts[0]
        def page(name):
            for _ in range(20):
                for pg in ctx.pages:
                    if name in pg.url: return pg
                time.sleep(0.5)
            raise Exception("no page "+name)
        app = page("sharer.html"); print("app window up:", app.title())
        app.fill("#viewer","http://localhost:8765"); app.click("#save")
        app.wait_for_selector("#qr svg", timeout=20000)
        url = app.inner_text("#url"); print("pair url:", url[:60], "...")
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
        pctx = b.new_context(viewport={"width":390,"height":780}); ph = pctx.new_page(); errs=[]
        ph.on("pageerror", lambda e: errs.append(str(e)))
        ph.goto(url)
        app.wait_for_selector("#ask", state="visible", timeout=20000); print("approval prompt shown on laptop; screen NOT captured yet:", app.inner_text("#status"))
        app.click("#allow"); time.sleep(6); print("DEBUG laptop:", app.inner_text("#status")); print("DEBUG phone:", ph.inner_text("#vstatus"))
        ph.wait_for_function("document.querySelector('#vvideo').videoWidth > 0", timeout=30000)
        print("phone sees laptop screen:", ph.evaluate("[document.querySelector('#vvideo').videoWidth, document.querySelector('#vvideo').videoHeight]"), "|", ph.inner_text("#vstatus"))
        print("laptop status:", app.inner_text("#status"), "| stop enabled:", not app.is_disabled("#stop"))
        ph.screenshot(path="/tmp/phone3.png")
        # stop from laptop
        app.click("#stop"); ph.wait_for_function("document.querySelector('#vvideo').style.display === 'none'", timeout=15000)
        print("after Stop: phone video hidden; laptop:", app.inner_text("#status"))
        # reconnect with same phone: no prompt
        ph.reload()
        ph.wait_for_function("document.querySelector('#vvideo').videoWidth > 0", timeout=30000)
        print("phone reconnected without a second prompt:", app.evaluate("document.querySelector('#ask').style.display") != "block")
        # a different phone must be asked, and Deny must keep the screen private
        pctx2 = b.new_context(viewport={"width":390,"height":780}); ph2 = pctx2.new_page()
        app.click("#stop"); time.sleep(1.5)
        ph2.goto(url); app.wait_for_selector("#ask", state="visible", timeout=20000); app.click("#deny")
        ph2.wait_for_function("document.querySelector('#vstatus').textContent.includes('did not approve')", timeout=15000)
        print("second phone denied:", ph2.inner_text("#vstatus"), "| video shown:", ph2.evaluate("document.querySelector('#vvideo').style.display"))
        print("errors:", errs); b.close()
finally:
    proc.terminate(); time.sleep(1); subprocess.run(["pkill","-f","desktop/node_modules/electron"])
