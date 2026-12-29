# Needs: node tests/peer_broker.js ; node tests/serve_dev.js
from playwright.sync_api import sync_playwright
Q = "?ph=127.0.0.1&pp=9000&pa=/&ps=0"
STUB = """
navigator.mediaDevices.getDisplayMedia = async () => {
  const c = document.createElement('canvas'); c.width = 640; c.height = 360; const x = c.getContext('2d'); let n = 0;
  setInterval(() => { x.fillStyle = '#0a7'; x.fillRect(0, 0, 640, 360); x.fillStyle = '#fff'; x.font = '48px sans-serif'; x.fillText('LAPTOP SCREEN ' + (n++), 40, 190); }, 66);
  return c.captureStream(15);
};
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800}); errs = []
    lap = ctx.new_page(); lap.add_init_script(STUB); lap.on("pageerror", lambda e: errs.append("lap:" + str(e)))
    lap.goto("http://localhost:8765/" + Q)
    lap.click("#bShare")                              # no camera, no pairing first: it pairs automatically
    lap.wait_for_selector("#badge", state="visible", timeout=15000)
    lap.click("#badgeShow")
    lap.wait_for_selector("#pqr svg", timeout=15000); url = lap.inner_text("#pcode")
    ph = ctx.new_page(); ph.set_viewport_size({"width": 390, "height": 780}); ph.on("pageerror", lambda e: errs.append("phone:" + str(e)))
    ph.goto(url)
    ph.wait_for_function("document.querySelector('#vvideo').videoWidth > 0", timeout=25000)
    print("phone status:", ph.inner_text("#vstatus"))
    print("phone video:", ph.evaluate("[document.querySelector('#vvideo').videoWidth, document.querySelector('#vvideo').videoHeight]"))
    ph.wait_for_timeout(1500)
    t1 = ph.evaluate("document.querySelector('#vvideo').currentTime"); ph.wait_for_timeout(1000)
    print("video advancing:", ph.evaluate("document.querySelector('#vvideo').currentTime") > t1)
    ph.screenshot(path="/tmp/phone2.png")
    lap.click("#pclose"); lap.click("#bShare")        # stop
    ph.wait_for_function("document.querySelector('#vvideo').style.display === 'none'", timeout=8000)
    print("phone video hidden after stop: True; laptop button:", lap.inner_text("#bShare"))
    print("errors:", errs); b.close()
