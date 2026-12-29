from playwright.sync_api import sync_playwright
# A fake camera stream showing a canvas with a QR code drawn on it (qrcode.js same lib the app uses to make QRs,
# so this proves the scanner can read what the app itself generates).
STUB = """
window.__qrTarget = 'http://localhost:8765/?pair=ga-test1234&ph=127.0.0.1&pp=9000&pa=%2F&ps=0';
navigator.mediaDevices.getUserMedia = async () => {
  const c = document.createElement('canvas'); c.width = 480; c.height = 480;
  const ctx = c.getContext('2d');
  const s = document.createElement('script'); s.src = '/vendor/qrcode.js';
  await new Promise(res => { s.onload = res; document.head.append(s); });
  const q = qrcode(0, 'M'); q.addData(window.__qrTarget); q.make();
  const n = q.getModuleCount(), cell = Math.floor(480 / (n + 4)), off = cell * 2;
  function paint() {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 480, 480);
    ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) ctx.fillRect(off + col * cell, off + r * cell, cell, cell);
  }
  paint(); setInterval(paint, 300);
  return c.captureStream(10);
};
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width": 390, "height": 780}); errs = []
    pg = ctx.new_page(); pg.add_init_script(STUB); pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8765/")
    pg.click("#bScan")
    pg.wait_for_url("**pair=ga-test1234**", timeout=15000)
    print("navigated to scanned URL:", pg.url)
    print("entered viewer mode:", pg.evaluate("document.body.classList.contains('viewer-mode')"))
    print("errors:", errs)
    b.close()
