from playwright.sync_api import sync_playwright
STUB_NEVER = """
window.Peer = class { constructor(){} on(){} connect(){ return { on(){}, send(){} }; } destroy(){} };
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_context().new_page()
    pg.add_init_script(STUB_NEVER)
    pg.goto("http://localhost:8765/?pair=ga-x")
    print("0) version stamp present:", pg.inner_text("body >> text=build").strip() if pg.locator("text=build").count() else pg.locator("div:has-text('build v')").first.inner_text())
    print("1) Cancel button visible while connecting:", pg.is_visible("#vReconnect"))
    pg.click("#vReconnect")
    print("2) status after clicking Cancel:", pg.inner_text("#vstatus"))
    b.close()
