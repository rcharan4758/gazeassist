from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
STUB = """
navigator.mediaDevices.getDisplayMedia = async () => {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360; const x = c.getContext('2d'); let n = 0;
  setInterval(() => { x.fillStyle = '#0a7'; x.fillRect(0,0,640,360); x.fillStyle='#fff'; x.font='40px sans-serif'; x.fillText('SCREEN ' + (n++), 40, 190); }, 66);
  return c.captureStream(15);
};
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    errs = []
    lapCtx = b.new_context(viewport={"width": 1280, "height": 800})
    lap = lapCtx.new_page(); lap.add_init_script(STUB); lap.on("pageerror", lambda e: errs.append("lap:" + str(e)))
    lap.goto("http://localhost:8765/" + Q)
    lap.click("#bShare")
    lap.wait_for_selector("#badge", state="visible", timeout=15000)
    lap.click("#badgeShow")
    lap.wait_for_selector("#pqr svg", timeout=15000)
    code = lap.inner_text("#pcodeBare").replace("Code: ", "").strip()
    qr_url = lap.inner_text("#pcode")
    print("laptop A's code:", code)

    # viewer 1: separate browser context = a genuinely different device (its own localStorage/token)
    v1ctx = b.new_context(viewport={"width": 390, "height": 780})
    v1 = v1ctx.new_page(); v1.on("pageerror", lambda e: errs.append("v1:" + str(e)))
    v1.goto(qr_url)
    v1.wait_for_function("document.querySelector('#vvideo').videoWidth > 0", timeout=20000)
    print("viewer 1 (phone, via QR link) connected:", v1.inner_text("#vstatus"))

    # viewer 2: another separate device, typing the code in instead of scanning
    v2ctx = b.new_context(viewport={"width": 1280, "height": 800})
    v2 = v2ctx.new_page(); v2.on("pageerror", lambda e: errs.append("v2:" + str(e)))
    v2.goto("http://localhost:8765/" + Q)
    v2.fill("#joinCode", code)
    v2.click("#bJoin")
    v2.wait_for_function("document.querySelector('#vvideo').videoWidth > 0", timeout=20000)
    print("viewer 2 (typed code) connected:", v2.inner_text("#vstatus"))

    lap.wait_for_timeout(500)
    print("laptop A now shows:", lap.inner_text("#pst"))

    t1a = v1.evaluate("document.querySelector('#vvideo').currentTime")
    t2a = v2.evaluate("document.querySelector('#vvideo').currentTime")
    v1.wait_for_timeout(1000)
    t1b = v1.evaluate("document.querySelector('#vvideo').currentTime")
    t2b = v2.evaluate("document.querySelector('#vvideo').currentTime")
    print("viewer 1 video advancing:", t1b > t1a, " viewer 2 video advancing:", t2b > t2a)

    v1.close()
    lap.wait_for_timeout(1500)
    print("after viewer 1 leaves, laptop shows:", lap.inner_text("#pst"))
    t2c = v2.evaluate("document.querySelector('#vvideo').currentTime")
    v2.wait_for_timeout(1000)
    t2d = v2.evaluate("document.querySelector('#vvideo').currentTime")
    print("viewer 2 still advancing after viewer 1 left:", t2d > t2c)
    print("errors:", errs)
    b.close()
