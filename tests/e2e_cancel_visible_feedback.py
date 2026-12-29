from playwright.sync_api import sync_playwright
STUB_NEVER = """
window.Peer = class { constructor(){} on(){} connect(){ return { on(){}, send(){} }; } destroy(){} };
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_context().new_page()
    pg.add_init_script(STUB_NEVER)
    pg.goto("http://localhost:8765/?pair=ga-x")
    pg.wait_for_timeout(500)
    print("before cancel:", pg.inner_text("#vstatus"))
    pg.click("#vReconnect")
    print("immediately after cancel (should visibly differ now):", pg.inner_text("#vstatus"))
    b.close()
