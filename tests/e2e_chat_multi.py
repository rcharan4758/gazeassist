from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    lap = b.new_context(viewport={"width": 1280, "height": 800}).new_page(); lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")
    v1 = b.new_context(viewport={"width": 390, "height": 780}).new_page(); v1.goto(url)
    v1.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    v2 = b.new_context(viewport={"width": 390, "height": 780}).new_page(); v2.goto(url)
    v2.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    v1.click("#vbChat"); v1.fill("#vchatInput", "hi from v1"); v1.click("#vchatSend")
    lap.wait_for_function("document.querySelector('#chatMsgs').textContent.includes('hi from v1')", timeout=10000)
    print("laptop got v1's message")
    v2.wait_for_function("document.querySelector('#vchatUnread').textContent === '1'", timeout=10000)
    v2.click("#vbChat")
    print("v2 (a different viewer) also received v1's chat via relay:", v2.inner_text("#vchatMsgs"))
    b.close()
