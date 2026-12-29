from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    lap = ctx.new_page()
    lap.goto("http://localhost:8765/" + Q)
    lap.click("#bPair")
    lap.wait_for_selector("#pqr svg", timeout=15000)
    code = lap.inner_text("#pcodeBare")
    print("1) dialog shows:", code)
    print("   badge visible while dialog open:", lap.is_visible("#badge"), "| badge code:", lap.inner_text("#badgeCode"))

    lap.click("#pclose")
    print("2) dialog closed:", not lap.is_visible("#pair"))
    print("   badge STILL visible after closing dialog:", lap.is_visible("#badge"), "| badge code:", lap.inner_text("#badgeCode"))

    lap.click("#badgeShow")
    print("3) clicking 'Show QR' on badge reopens dialog:", lap.is_visible("#pair"), "| qr present:", lap.locator("#pqr svg").count() > 0)

    lap.click("#pclose")
    lap.click("#badgeStop")
    print("4) after Stop from badge: badge gone:", not lap.is_visible("#badge"), "| share button reset:", lap.inner_text("#bShare"))
    b.close()
