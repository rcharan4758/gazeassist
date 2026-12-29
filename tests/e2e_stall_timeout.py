from playwright.sync_api import sync_playwright
import time
# Fake Peer that "opens" after 15s (slower than old 9s cutoff, faster than new 30s cutoff)
STUB_SLOW = """
window.Peer = class {
  constructor(){ this._l = {}; setTimeout(() => { (this._l.open||[]).forEach(f=>f()); }, 15000); }
  on(ev, fn){ (this._l[ev] = this._l[ev]||[]).push(fn); }
  connect(){ return { on(){}, send(){} }; }
  destroy(){ this._destroyed = true; }
};
"""
STUB_NEVER = """
window.Peer = class { constructor(){} on(){} connect(){ return { on(){}, send(){} }; } destroy(){} };
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])

    pg = b.new_context().new_page()
    pg.add_init_script(STUB_SLOW)
    pg.goto("http://localhost:8765/?pair=ga-x")
    t0 = time.time()
    pg.wait_for_function("document.querySelector('#vstatus').textContent.includes('Still trying')", timeout=12000)
    print("1) early message shown at ~%.1fs:" % (time.time()-t0), pg.inner_text("#vstatus"))
    pg.wait_for_timeout(8000)  # total ~17s, past where open() fires at 15s, well before the 30s kill
    print("2) at ~17s, status (should NOT be the 'retry' message, connection wasn't killed):", pg.inner_text("#vstatus"))

    pg2 = b.new_context().new_page()
    pg2.add_init_script(STUB_NEVER)
    pg2.goto("http://localhost:8765/?pair=ga-y")
    t0 = time.time()
    pg2.wait_for_function("document.querySelector('#vstatus').textContent.includes('Can\u2019t reach')", timeout=35000)
    print("3) truly-never-responds case eventually gives the retry message at ~%.1fs" % (time.time()-t0))
    b.close()
