from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox", "--auto-accept-this-tab-capture"])
    lap = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    lap.on("pageerror", lambda e: errs.append(str(e)))
    lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000); lap.click("#pclose")
    lap.click("#bChat")
    lap.fill("#chatInput", "before float"); lap.click("#chatSend")

    lap.click("#chatFloat")
    lap.wait_for_timeout(1500)
    n_pages = len(b.contexts[0].pages)
    print("1) pages after Float click:", n_pages)
    pip = b.contexts[0].pages[-1] if n_pages > 1 else None
    if pip:
        print("2) pip window shows prior message:", pip.inner_text("#chatMsgs"))
        pip.fill("#chatInput", "from the floating window"); pip.click("#chatSend")
        print("3) sent from pip window OK")
        pip.close()
        lap.wait_for_timeout(600)
        print("4) back on main page, chat restored (not display:none):", lap.eval_on_selector("#chat", "e => getComputedStyle(e).display"))
        print("5) message sent from pip still in the box:", lap.inner_text("#chatMsgs"))
    print("errors:", errs)
    b.close()
