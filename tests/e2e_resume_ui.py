"""Browser lifecycle/UI regression with simulated PeerJS transport.
Run: node tests/serve_dev.js; CHROME_BIN=/path/to/chrome python tests/e2e_resume_ui.py
Actual WebRTC/iOS behavior still needs a physical device test.
"""
import os
from playwright.sync_api import sync_playwright

FAKE_PEER = """
window.peers=[];
class Events{
  constructor(){this.handlers={};}
  on(n,f){(this.handlers[n] ||= []).push(f);}
  emit(n,v){for(const f of this.handlers[n]||[])f(v);}
}
window.Peer=class extends Events{
  constructor(){super();window.peers.push(this);setTimeout(()=>{if(!this.destroyed)this.emit('open')},30);}
  connect(code){const c=this.conn=new Events();c.code=code;c.open=true;
    c.send=m=>{if(m.t==='hello'){c.token=m.token;setTimeout(()=>c.emit('data',{t:'l',vw:800,vh:600,blocks:[],sharing:false}),20)}};
    setTimeout(()=>c.emit('open'),20);return c;
  }
  destroy(){this.destroyed=true;if(this.conn){this.conn.open=false;this.conn.emit('close');}}
};
"""
with sync_playwright() as p:
    args=["--no-sandbox","--disable-dev-shm-usage"]
    if os.getenv("CHROME_BIN")=="/tmp/chromium": args += ["--single-process","--no-zygote"]
    b=p.chromium.launch(executable_path=os.getenv("CHROME_BIN"),headless=True,args=args)
    ctx=b.new_context(viewport={"width":390,"height":844})
    ctx.add_init_script(FAKE_PEER)
    ph=ctx.new_page()
    errors=[]
    ph.on("pageerror",lambda e:errors.append(str(e)))
    url="http://127.0.0.1:8765/?pair=ga-p-resume-example"
    ph.goto(url)
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')")
    assert ph.is_visible("#vReconnect")
    token=ph.evaluate("peers[0].conn.token")
    ph.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))")
    assert "Paused" in ph.inner_text("#vstatus")
    assert ph.evaluate("peers[0].destroyed")
    ph.evaluate("Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))")
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')")
    assert ph.evaluate("peers.length")==2
    assert ph.evaluate("peers[1].conn.token")==token
    assert ph.evaluate("peers[1].conn.code")=="ga-p-resume-example"
    ph.click("#vReconnect")
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')")
    assert ph.evaluate("peers.length")==3
    ph.goto("http://127.0.0.1:8765/")
    assert ph.is_visible("#resumePair")
    ph.click("#resumePair")
    ph.wait_for_function("document.querySelector('#vstatus').textContent.startsWith('Connected')")
    assert ph.url==url
    ph.click("#vLeave")
    ph.wait_for_url("http://127.0.0.1:8765/")
    assert not ph.is_visible("#resumePair")
    assert not errors,errors
    print("Browser UI: background/foreground, token preservation, manual reconnect, home-screen relaunch, leave/forget passed")
    b.close()
