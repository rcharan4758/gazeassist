from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    lap = b.new_context(viewport={"width": 1280, "height": 800}).new_page(); lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode")
    ph = b.new_context(viewport={"width": 390, "height": 780}).new_page(); ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.includes('Connected')", timeout=20000)
    lap.click("#pclose")

    lap.click("#bChat")
    box_open = lap.eval_on_selector("#chat", "e => e.getBoundingClientRect().right")
    print("1) laptop chat open, right edge near screen edge:", box_open)
    lap.click("#chatTab")
    lap.wait_for_timeout(300)
    box_min = lap.eval_on_selector("#chat", "e => e.getBoundingClientRect().right")
    print("2) after minimize, box slid mostly off-screen (right edge much further right):", box_min, "arrow now:", lap.inner_text("#chatTab"))
    print("   still technically 'open' (display flex, not none):", lap.eval_on_selector("#chat", "e => getComputedStyle(e).display"))

    ph.click("#vbChat")
    ph.click("#vchatInput"); ph.fill("#vchatInput", "u there?"); ph.click("#vchatSend")
    lap.wait_for_timeout(800)
    print("3) laptop chat still minimized but got unread badge from new message:", lap.is_visible("#chatUnread"), lap.inner_text("#chatUnread"))

    lap.click("#chatTab")
    lap.wait_for_timeout(300)
    box_restored = lap.eval_on_selector("#chat", "e => e.getBoundingClientRect().right")
    print("4) clicking tab again restores position:", box_restored == box_open, "| unread cleared:", not lap.is_visible("#chatUnread"))
    print("5) message was there all along:", lap.inner_text("#chatMsgs"))
    b.close()
