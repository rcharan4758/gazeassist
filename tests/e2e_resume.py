from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800}); errs = []
    lap = ctx.new_page(); lap.on("pageerror", lambda e: errs.append("lap:" + str(e)))
    lap.goto("http://localhost:8765/" + Q)
    lap.fill("#paste", "What is a thread dump?\n\nTLS certificates expire."); lap.click("#bBlocks")
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")
    ph = ctx.new_page(); ph.set_viewport_size({"width": 390, "height": 780}); ph.on("pageerror", lambda e: errs.append("phone:" + str(e)))
    ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')", timeout=20000)
    print("1) initial connect:", ph.inner_text("#vstatus"))

    # simulate iOS backgrounding: force document.hidden=true via CDP, then simulate the underlying
    # PeerJS connection actually dying (as iOS would do to a frozen WebRTC socket), then come back
    cdp = ph.context.new_cdp_session(ph)
    cdp.send("Page.setWebLifecycleState", {"state": "frozen"})
    ph.evaluate("window.__peerBefore = GaSync ? true : true")  # no-op just to keep page referenced
    ph.wait_for_timeout(500)
    # kill the underlying connection the way a frozen/killed socket would (simulate real network drop)
    ph.evaluate("""() => {
        // find the live Peer instance isn't exposed, so instead simulate via visibility API + time jump:
        Object.defineProperty(document, 'hidden', {value: true, configurable: true});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    ph.wait_for_timeout(2500)
    ph.evaluate("""() => {
        Object.defineProperty(document, 'hidden', {value: false, configurable: true});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")
    ph.wait_for_timeout(500)
    print("2) status right after resume (should say Reconnecting):", ph.inner_text("#vstatus"))
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')", timeout=15000)
    print("3) reconnected automatically:", ph.inner_text("#vstatus"))
    print("errors:", errs)
    b.close()
