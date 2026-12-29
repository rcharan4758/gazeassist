from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    errs = []
    lap = b.new_context(viewport={"width": 1280, "height": 800}).new_page(); lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")
    ctx2 = b.new_context(viewport={"width": 1280, "height": 800})
    ph = ctx2.new_page(); ph.on("pageerror", lambda e: errs.append(str(e)))
    ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    ph.click("#vbChat")
    ph.fill("#vchatInput", "hi from viewer"); ph.click("#vchatSend")
    ph.click("#vchatFloat")
    ph.wait_for_timeout(1200)
    pages = ctx2.pages
    print("1) viewer pip opened:", len(pages))
    pip = pages[-1]
    print("2) pip shows prior msg:", pip.inner_text("#vchatMsgs"))
    pip.fill("#vchatInput", "from floating viewer window"); pip.click("#vchatSend")
    lap.wait_for_function("document.querySelector('#chatMsgs')?.textContent.includes('from floating viewer window') || document.body.classList.contains('viewer-mode')", timeout=5000)
    pip.close()
    ph.wait_for_timeout(500)
    print("3) viewer chat restored after closing pip:", ph.eval_on_selector("#vchat", "e => getComputedStyle(e).display"))
    print("4) both messages retained:", ph.inner_text("#vchatMsgs"))
    print("errors:", errs)
    b.close()
