from playwright.sync_api import sync_playwright
Q="?ph=127.0.0.1&pp=9000&pa=/&ps=0"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width":1280,"height":800})
    lap = ctx.new_page(); errs=[]
    lap.on("pageerror", lambda e: errs.append("lap:"+str(e)))
    lap.goto("http://localhost:8765/"+Q)
    lap.fill("#paste","What is a thread dump?\n\nTLS certificates expire.\n\nPick this block last."); lap.click("#bBlocks")
    lap.click("#bPair"); lap.wait_for_selector("#pqr svg", timeout=15000)
    url = lap.inner_text("#pcode"); print("pair url:", url[:70], "...")
    ph = ctx.new_page(); ph.set_viewport_size({"width":390,"height":780})
    ph.on("pageerror", lambda e: errs.append("phone:"+str(e)))
    ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')", timeout=20000)
    print("phone status:", ph.inner_text("#vstatus"))
    print("laptop pair status:", lap.inner_text("#pst"))
    ph.wait_for_selector("#vmap .vb", timeout=5000); print("phone blocks drawn:", ph.locator("#vmap .vb").count())
    lap.click("#pclose"); lap.check("#mouseG")
    box = lap.locator("#nb .block").nth(1).bounding_box()
    cx, cy = box["x"]+box["width"]/2, box["y"]+box["height"]/2
    for i in range(12): lap.mouse.move(cx+i, cy)
    lap.wait_for_timeout(2600)
    left = ph.evaluate("document.querySelector('#vdot').style.left"); top = ph.evaluate("document.querySelector('#vdot').style.top")
    print("phone dot:", left, top, " expected ~", round(cx/1280*100), "%", round(cy/800*100), "%")
    print("highlighted on phone:", ph.locator("#vmap .vb.gz").inner_text())
    ph.screenshot(path="/tmp/phone.png")
    print("errors:", errs); b.close()
