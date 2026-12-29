from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    lap = b.new_context(viewport={"width": 1280, "height": 800}).new_page(); lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")
    ph = b.new_context(viewport={"width": 390, "height": 780}).new_page(); ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    ph.click("#vbChat")
    box1 = ph.eval_on_selector("#vchat", "e => e.getBoundingClientRect()")
    print("1) chat box position (bottom-right-ish):", box1)
    # scroll the viewer page to confirm it's fixed, not pushed down with content
    ph.evaluate("window.scrollTo(0, 500)")
    box2 = ph.eval_on_selector("#vchat", "e => e.getBoundingClientRect()")
    print("2) same position after scrolling (fixed, not in-flow):", box2)
    print("3) close button works:", end=" ")
    ph.click("#vchatClose")
    print(not ph.is_visible("#vchat"))
    b.close()
