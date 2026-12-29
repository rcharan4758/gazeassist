from playwright.sync_api import sync_playwright
import time
STUB = """
window.Peer = class { constructor(){} on(){} connect(){ return { on(){}, send(){} }; } destroy(){} };
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_context().new_page()
    pg.add_init_script(STUB)
    pg.goto("http://localhost:8765/?pair=ga-doesnotmatter")
    t0 = time.time()
    pg.wait_for_function("document.querySelector('#vstatus').textContent.includes('Still trying')", timeout=15000)
    print("stall message appeared after ~%.1fs:" % (time.time() - t0), pg.inner_text("#vstatus"))
    b.close()
