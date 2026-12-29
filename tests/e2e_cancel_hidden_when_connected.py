from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    lap = b.new_context().new_page(); lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")
    ph = b.new_context().new_page(); ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    assert ph.is_visible("#vReconnect")
    print("Reconnect button available after connection")
    b.close()
