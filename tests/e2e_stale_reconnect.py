from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800}); errs = []
    lap = ctx.new_page(); lap.on("pageerror", lambda e: errs.append("lap:" + str(e)))
    lap.goto("http://localhost:8765/" + Q)
    lap.fill("#paste", "What is a thread dump?"); lap.click("#bBlocks")
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")

    ph = ctx.new_page(); ph.set_viewport_size({"width": 390, "height": 780}); ph.on("pageerror", lambda e: errs.append("phone:" + str(e)))
    ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')", timeout=20000)
    print("1) first phone connected:", ph.inner_text("#vstatus"))
    print("   laptop sees it connected:", lap.inner_text("#pst"))

    # Simulate the laptop's view of that old connection going silently dead (frozen phone, no close event
    # ever fires on the laptop side -- this is the actual long-background scenario), WITHOUT closing the
    # phone tab itself. We just stop it from responding -- freeze its event loop via CDP -- then open a
    # second tab standing in for "the same phone coming back from background" (a fresh anonymous peer id,
    # same approved token, same pairing code) to see whether the laptop accepts the reconnect.
    cdp = ph.context.new_cdp_session(ph)
    cdp.send("Page.setWebLifecycleState", {"state": "frozen"})

    ph2 = ctx.new_page(); ph2.set_viewport_size({"width": 390, "height": 780})
    ph2.add_init_script("try { localStorage.setItem('ga-token', " + repr(ph.evaluate("localStorage.getItem('ga-token')")) + "); } catch(e){}")
    ph2.goto(url)
    ph2.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')", timeout=20000)
    print("2) reconnecting phone (frozen original still 'open' on laptop) got through:", ph2.inner_text("#vstatus"))
    print("   laptop status:", lap.inner_text("#pst"))
    print("errors:", errs)
    b.close()
