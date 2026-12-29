"""Run with local test app and updated PeerServer on 9000. CHROME_BIN may override browser path."""
import os
from playwright.sync_api import sync_playwright, expect
BASE="http://localhost:8765/"
Q="?ph=127.0.0.1&pp=9000&pa=/&ps=0"
STUB="""
navigator.mediaDevices.getDisplayMedia=async()=>{
 const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d');let n=0;
 const paint=()=>{x.fillStyle='#268b73';x.fillRect(0,0,640,360);x.fillStyle='#fff';x.font='40px sans-serif';x.fillText('Test screen '+(n++),20,180);};
 paint();setInterval(paint,66);return c.captureStream(15);
};
"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv("CHROME_BIN","/usr/bin/google-chrome"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"])
    laptop=b.new_context(viewport={"width":1280,"height":800}).new_page()
    laptop.add_init_script(STUB)
    errors=[]
    for name,page in [("laptop",laptop)]:
        page.on("pageerror",lambda e,n=name:errors.append(n+":"+str(e)))
    laptop.goto(BASE+Q)
    laptop.click("#bShare")
    laptop.wait_for_selector("#badge",state="visible")
    laptop.click("#badgeShow")
    laptop.wait_for_selector("#pqr svg",timeout=20000)
    url=laptop.inner_text("#pcode")
    code=laptop.inner_text("#badgeCode")
    assert code.startswith("ga-") and "pair="+code in url
    print("Registered laptop; QR link uses the selected test broker",flush=True)
    phone=b.new_context(viewport={"width":390,"height":780}).new_page()
    phone.on("pageerror",lambda e:errors.append("phone:"+str(e)))
    phone.goto(url)
    phone.wait_for_function("document.querySelector('#vvideo').videoWidth > 0",timeout=35000)
    expect(phone.locator("#vstatus")).to_contain_text("showing the laptop screen",timeout=15000)
    t0=phone.evaluate("document.querySelector('#vvideo').currentTime")
    phone.wait_for_timeout(1200)
    assert phone.evaluate("document.querySelector('#vvideo').currentTime")>t0
    print("QR pairing: actual WebRTC video is playing and advancing",flush=True)
    phone2=b.new_context(viewport={"width":390,"height":780}).new_page()
    phone2.on("pageerror",lambda e:errors.append("phone2:"+str(e)))
    phone2.goto(BASE+Q);phone2.fill("#joinCode",code);phone2.click("#bJoin")
    phone2.wait_for_function("document.querySelector('#vvideo').videoWidth > 0",timeout=35000)
    expect(laptop.locator("#pst")).to_contain_text("2 devices connected",timeout=15000)
    print("Manual code: second isolated viewer receives screen",flush=True)
    laptop.click("#pclose");laptop.click("#bShare")
    expect(phone.locator("#vvideo")).to_be_hidden(timeout=10000)
    expect(phone2.locator("#vvideo")).to_be_hidden(timeout=10000)
    laptop.click("#bShare")
    phone.wait_for_function("document.querySelector('#vvideo').videoWidth > 0",timeout=25000)
    print("Share stop and restart recovered video",flush=True)
    laptop.click("#badgeStop")
    expect(laptop.locator("#badge")).to_be_hidden()
    expect(phone.locator("#vvideo")).to_be_hidden(timeout=15000)
    assert not errors,errors
    print("Unpair released capture and disconnected viewers",flush=True)
    b.close()
