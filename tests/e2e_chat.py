from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    lapCtx = b.new_context(viewport={"width": 1280, "height": 800})
    lap = lapCtx.new_page(); lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair")
    lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")

    phCtx = b.new_context(viewport={"width": 390, "height": 780})
    ph = phCtx.new_page(); ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    print("1) phone connected")

    lap.click("#pclose")
    lap.click("#bChat")
    lap.fill("#chatInput", "hey can you see my screen ok?")
    lap.click("#chatSend")
    print("2) laptop's own bubble shows:", lap.inner_text("#chatMsgs"))

    ph.wait_for_selector("#vchatUnread", state="visible", timeout=10000)
    print("3) phone shows unread badge before opening chat:", ph.inner_text("#vchatUnread"))
    ph.click("#vbChat")
    print("4) phone chat panel shows laptop's message:", ph.inner_text("#vchatMsgs"))

    ph.fill("#vchatInput", "yep loud and clear")
    ph.click("#vchatSend")
    lap.wait_for_function("document.querySelector('#chatMsgs').textContent.includes('loud and clear')", timeout=10000)
    print("5) laptop sees phone's reply:", lap.inner_text("#chatMsgs"))
    print("6) laptop unread badge (should be hidden, panel was already open):", lap.is_visible("#chatUnread"))
    b.close()
