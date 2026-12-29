// Laptop-to-phone gaze mirror over WebRTC (PeerJS). The broker handles signaling, not the screen.
(function () {
  const params = new URLSearchParams(location.search);
  const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
  const OWN_BROKER_HOST = 'gazeassist-broker.onrender.com';
  const own = { kind: 'r', host: OWN_BROKER_HOST, port: 443, path: '/', secure: true };
  const cloud = { kind: 'p' }; // omit host/path to use PeerJS's documented cloud defaults
  function overrideBroker() {
    if (!params.get('ph')) return null;
    return { kind: 'x', host: params.get('ph'), port: +params.get('pp') || 443, path: params.get('pa') || '/', secure: params.get('ps') !== '0' };
  }
  function brokerFor(code) {
    // Codes identify the selected broker, so a phone typing the short code cannot accidentally use the other one.
    if (/^ga-p-/i.test(code || '')) return cloud;
    if (/^ga-r-/i.test(code || '')) return own;
    return overrideBroker() || own;
  }
  function peerOpts(broker) {
    const o = { config: { iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      // Keep PeerJS's bundled public TURN options as well as the original relay.
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
    ] } };
    if (broker.host) Object.assign(o, { host: broker.host, port: broker.port, path: broker.path, secure: broker.secure });
    return o;
  }
  function shareUrl(base, id, broker) {
    const u = new URL(base);
    u.searchParams.set('pair', id);
    for (const k of ['ph','pp','pa','ps']) u.searchParams.delete(k);
    if (broker.kind === 'x') {
      u.searchParams.set('ph', broker.host);u.searchParams.set('pp', broker.port);
      u.searchParams.set('pa', broker.path);u.searchParams.set('ps', broker.secure ? '1' : '0');
    }
    return u.href;
  }
  function load(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });
  }
  function newCode(kind) {
    const b = crypto.getRandomValues(new Uint8Array(12));
    return 'ga-' + (kind === 'p' || kind === 'r' ? kind + '-' : '') + [...b].map(x => ALPHA[x % ALPHA.length]).join('');
  }
  const reason = e => String(e && (e.type || e.message) || 'unknown error');
  const brokerName = b => b.kind === 'p' ? 'PeerJS Cloud' : b.kind === 'r' ? 'Render broker' : 'custom broker';

  // ---------------- laptop side ----------------
  async function host({ onStatus, getLayout, id: fixedId, approve, viewerUrl, onChat }) {
    const asset = f => (location.protocol === 'file:' ? './vendor/' : '/vendor/') + f;
    if (!window.Peer) await load(asset('peerjs.min.js'));
    if (!window.qrcode) await load(asset('qrcode.js'));
    const custom = overrideBroker();
    let broker = fixedId ? brokerFor(fixedId) : custom || own;
    let id = fixedId || newCode(broker.kind);
    const viewers = new Map();
    let peer = null, lastG = 0, timer = null, url = '', svg = '', stream = null, closed = false, ready = false;
    let attempt = 0, brokerTimer = null, retryTimer = null, reconnectTimer = null;
    let brokerOpened = false;
    const pendingConnections = new Set();
    const openViewers = () => [...viewers.values()].filter(v => v.conn && v.conn.open);
    const safeSend = (c,m) => { try { if(c.open) c.send(m); } catch (_) {} };
    const sendRaw = m => { for (const v of openViewers()) safeSend(v.conn,m); };
    const layoutMessage = () => Object.assign({ t: 'l', sharing: !!stream }, getLayout());
    const sendLayout = () => sendRaw(layoutMessage());
    const report = () => { if (!closed && ready) onStatus({ state: openViewers().length ? 'connected' : 'waiting', id, url, svg, count: openViewers().length, broker: brokerName(broker) }); };
    function closeCall(v) { const call=v.call;v.call=null;if(call)try{call.close();}catch(_){} }
    function startCallFor(v) {
      if (!stream || !v.conn.open || v.call || !ready) return;
      safeSend(v.conn,{ t:'s', on:true });
      try {
        const call=peer.call(v.conn.peer, stream);
        if (!call) throw new Error('Media call could not start');
        v.call=call;
        call.on('close',()=>{if(v.call===call)v.call=null;});
        call.on('error',()=>{if(v.call===call)closeCall(v);safeSend(v.conn,{t:'media-error'});});
      } catch (_) { safeSend(v.conn,{t:'media-error'}); }
    }
    function clearTimers(){clearTimeout(brokerTimer);clearTimeout(retryTimer);clearTimeout(reconnectTimer);}
    function disposePeer(){
      clearTimers();++attempt;
      const old=peer;peer=null;ready=false;
      for(const c of pendingConnections)try{c.close();}catch(_){}
      pendingConnections.clear();
      for(const v of viewers.values()){closeCall(v);try{v.conn.close();}catch(_){}}
      viewers.clear();clearInterval(timer);
      if(old)try{old.destroy();}catch(_){}
    }
    function fail(message, canFallback) {
      if(closed)return;
      disposePeer();
      if(canFallback && !fixedId && !custom && broker.kind==='r' && !brokerOpened){
        broker=cloud;id=newCode('p');url='';svg='';
        onStatus({state:'starting',message:'Render is slow or unreachable. Trying PeerJS Cloud…'});
        create(0);return;
      }
      api.stopShare();
      onStatus({state:'error',message, id: '', count:0});
    }
    function create(tries) {
      if(closed)return;
      const serial=++attempt;
      ready=false;
      const current=peer=new Peer(id,peerOpts(broker));
      const valid=()=>!closed && serial===attempt && peer===current;
      onStatus({state:'starting',message:'Connecting to '+brokerName(broker)+'…'});
      // Render free instances can take about a minute to wake. Use an explicit cloud fallback for new web sessions.
      brokerTimer=setTimeout(()=>{if(valid()&&!ready)fail('Could not reach '+brokerName(broker)+'. Stop and try again.',true);},broker.kind==='r'&&!fixedId?25000:65000);
      current.on('open', () => {
        if(!valid())return;
        clearTimeout(brokerTimer);clearTimeout(reconnectTimer);
        ready=true;brokerOpened=true;
        url=shareUrl(viewerUrl || location.origin + location.pathname,id,broker);
        const qr=qrcode(0,'M');qr.addData(url);qr.make();
        svg=qr.createSvgTag({cellSize:5,margin:2,scalable:true});
        report();
        for(const v of openViewers())startCallFor(v);
      });
      current.on('connection',c=>{
        if(!valid()){c.close();return;}
        pendingConnections.add(c);
        let settled=false, approved=false, ended=false, tok;
        const helloTimer=setTimeout(()=>{if(!settled){try{c.close();}catch(_){}}},15000);
        c.on('data',async m=>{
          if(!valid() || ended || !m)return;
          if(m.t==='hello'){
            if(settled)return;settled=true;clearTimeout(helloTimer);
            tok=String(m.token || ('anon-'+Math.random())).slice(0,128);
            let ok=true;try{ok=approve?await approve(tok):true;}catch(_){ok=false;}
            if(!valid()||ended||!c.open)return;
            if(!ok){safeSend(c,{t:'denied'});setTimeout(()=>c.close(),200);return;}
            approved=true;pendingConnections.delete(c);
            const old=viewers.get(tok);
            const v={conn:c,call:null};viewers.set(tok,v);
            if(old&&old.conn!==c){closeCall(old);try{old.conn.close();}catch(_){}}
            safeSend(c,layoutMessage());report();clearInterval(timer);timer=setInterval(sendLayout,2000);
            startCallFor(v);return;
          }
          if(!approved || viewers.get(tok)?.conn!==c)return;
          if(m.t==='media-retry'){const v=viewers.get(tok);closeCall(v);startCallFor(v);return;}
          if(m.t==='c'){
            const text=String(m.text||'').slice(0,2000);if(!text)return;
            if(onChat)try{onChat({text,from:'phone'});}catch(_){}
            for(const v of openViewers())if(v.conn!==c)safeSend(v.conn,{t:'c',text,from:'phone'});
          }
        });
        c.on('close',()=>{
          ended=true;clearTimeout(helloTimer);pendingConnections.delete(c);
          const v=viewers.get(tok);
          if(v&&v.conn===c){viewers.delete(tok);closeCall(v);}
          if(!viewers.size)clearInterval(timer);
          if(valid())report();
        });
        c.on('error',()=>{try{c.close();}catch(_){}});
      });
      current.on('disconnected',()=>{
        if(!valid())return;
        ready=false;
        onStatus({state:'starting',id,url,svg,count:openViewers().length,message:'Signaling disconnected; reconnecting to the same broker…'});
        try{current.reconnect();}catch(_){}
        clearTimeout(reconnectTimer);
        reconnectTimer=setTimeout(()=>{if(valid()&&!ready)fail('Signaling connection lost. Stop sharing, then reconnect.',false);},30000);
      });
      current.on('error',e=>{
        if(!valid())return;
        const type=reason(e);
        if(type==='unavailable-id' && fixedId && tries<5){
          disposePeer();onStatus({state:'starting',message:'Waiting for the previous session to clear…'});
          retryTimer=setTimeout(()=>create(tries+1),3000);return;
        }
        if(!ready) fail('Signaling problem: '+type,true);
        else if(type==='network' || type==='socket-error' || type==='socket-closed' || type==='server-error') {
          // Keep the same registration when possible; the disconnected handler handles recovery.
          onStatus({state:'starting',id,url,svg,count:openViewers().length,message:'Signaling problem: '+type+'. Reconnecting…'});
          try{if(current.disconnected&&!current.destroyed)current.reconnect();}catch(_){}
          clearTimeout(reconnectTimer);
          reconnectTimer=setTimeout(()=>{if(valid()&&(current.disconnected||current.destroyed))fail('Signaling connection lost. Stop and try again.',false);},30000);
        } else if(type!=='peer-unavailable') onStatus({state:'error',id,url,svg,message:'Connection problem: '+type,count:openViewers().length});
      });
    }
    create(0);
    const api={
      sendGaze(m){const n=performance.now();if(n-lastG<66)return;lastG=n;sendRaw(Object.assign({t:'g'},m));},
      sendLayout,
      sendChat(text){text=String(text||'').slice(0,2000);if(text)sendRaw({t:'c',text,from:'laptop'});},
      startShare(st){
        if(closed){st.getTracks().forEach(t=>t.stop());return;}
        if(stream&&stream!==st)api.stopShare();stream=st;
        const track=st.getVideoTracks()[0];if(track)track.addEventListener('ended',()=>{if(stream===st)api.stopShare();},{once:true});
        sendLayout();for(const v of viewers.values())startCallFor(v);
      },
      stopShare(){
        const old=stream;stream=null;
        for(const v of viewers.values())closeCall(v);
        if(old)old.getTracks().forEach(t=>t.stop());sendRaw({t:'s',on:false});sendLayout();
      },
      sharing(){return !!stream;},
      connected(){return openViewers().length>0;},
      viewerCount(){return openViewers().length;},
      disconnectPhone(){for(const v of viewers.values())try{v.conn.close();}catch(_){}},
      close(){closed=true;api.stopShare();disposePeer();}
    };
    return api;
  }

  // A random id kept on this phone, so the laptop can recognise a phone it already approved.
  function token() {
    try { let t = localStorage.getItem('ga-token'); if (!t) { t = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('ga-token', t); } return t; }
    catch (_) { return 'anon-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join(''); }
  }

  // ---------------- phone side ----------------
  function viewer(code, { onChat, onConnected } = {}) {
    const $ = s => document.querySelector(s);
    const deviceToken = token();
    const vid = $('#vvideo'), map = $('#vmap'), dot = $('#vdot'), trail = $('#vtrail'), tctx = trail.getContext('2d'), status = $('#vstatus'), reconnBtn = $('#vReconnect');
    let denied = false, seenLayout = false, activeConn = null;
    let peer = null, layout = null, pts = [], blocksEl = new Map(), lastJSON = '', lastB = null, lastP = 0;
    let generation=0, retryTimer=null, phaseTimer=null, warnTimer=null, mediaTimer=null, activeCall=null, connecting=false;
    let screenExpected=false, mediaRetries=0, retryCount=0;
    let suspended=false, lastContact=0, lastTick=Date.now(), played=false, unhealthySince=null;
    let lastVideoTime=0, lastVideoProgress=Date.now();
    const foreground=()=>!suspended&&!document.hidden;
    const setStatus = (t, ok) => { status.textContent = t; status.className = ok ? 'ok' : ''; if (reconnBtn) {reconnBtn.style.display = '';reconnBtn.textContent=ok||connecting?'Reconnect':'Retry';} };
    const clearPhase = ()=>{clearTimeout(phaseTimer);clearTimeout(warnTimer);};
    const clearMedia = ()=>clearTimeout(mediaTimer);
    function dropMedia() {
      clearMedia();played=false;unhealthySince=null;vid.onplaying=null;
      const old=activeCall;activeCall=null;
      if(old)try{old.close();}catch(_){}
      vid.pause?.();vid.srcObject=null;vid.style.display='none';map.parentElement.style.display='';
    }
    function dispose(){
      ++generation;clearPhase();clearMedia();clearTimeout(retryTimer);retryTimer=null;
      const p=peer;peer=null;activeConn=null;dropMedia();connecting=false;seenLayout=false;lastContact=0;
      if(p)try{p.destroy();}catch(_){}
    }
    function retry(message, automatic=true){
      dispose();setStatus(message,false);
      if(!foreground())return;
      if(automatic&&!denied&&retryCount<3){
        const wait=3000*(++retryCount);
        retryTimer=setTimeout(()=>{retryTimer=null;if(foreground())connect('Reconnecting…');},wait);
      }
    }
    function restart(label){
      if(!foreground()||denied)return;
      retryCount=0;lastTick=Date.now();connect(label||'Reconnecting to laptop…');
    }
    if(reconnBtn)reconnBtn.onclick=()=>{denied=false;restart();};
    function watchMedia(serial){
      clearMedia();
      mediaTimer=setTimeout(()=>{
        if(generation!==serial||!foreground()||!screenExpected||played)return;
        if(mediaRetries<2&&activeConn?.open){
          mediaRetries++;dropMedia();setStatus('Screen video is slow. Retrying the media connection…');
          try{activeConn.send({t:'media-retry'});}catch(_){}
          watchMedia(serial);
        }else{connecting=false;retry('Screen video unavailable. Reconnecting to the same laptop…');}
      },12000);
    }

    function fit() {
      if (!layout) return;
      const ratio = layout.vw / layout.vh, maxW = innerWidth - 24, maxH = innerHeight - 90;
      const w = Math.min(maxW, maxH * ratio);
      map.style.width = w + 'px'; map.style.height = (w / ratio) + 'px';
      trail.width = Math.round(w); trail.height = Math.round(w / ratio);
    }
    function draw(l) {
      const j = JSON.stringify(l.blocks) + l.vw + 'x' + l.vh;
      if (j === lastJSON) return;           // unchanged layout: keep the DOM and the highlight
      lastJSON = j; layout = l; fit(); blocksEl.forEach(e => e.remove()); blocksEl.clear();
      for (const b of l.blocks) {
        const e = document.createElement('div'); e.className = 'vb' + (b.q ? ' q' : '');
        Object.assign(e.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' });
        e.textContent = b.l; map.append(e); blocksEl.set(String(b.id), e);
      }
      const cur = blocksEl.get(String(lastB)); if (cur) { cur.classList.add('gz'); cur.style.setProperty('--p', lastP + '%'); }
    }
    function gaze(m) {
      lastB = m.b; lastP = Math.round((m.p || 0) * 100);
      dot.style.display = 'block'; dot.style.left = m.x * 100 + '%'; dot.style.top = m.y * 100 + '%';
      blocksEl.forEach((e, id) => e.classList.toggle('gz', String(m.b) === id));
      const cur = blocksEl.get(String(m.b)); if (cur) cur.style.setProperty('--p', Math.round((m.p || 0) * 100) + '%');
      pts.push({ x: m.x * trail.width, y: m.y * trail.height }); if (pts.length > 40) pts.shift();
      tctx.clearRect(0, 0, trail.width, trail.height);
      pts.forEach((q, i) => { tctx.fillStyle = 'rgba(239,107,107,' + (i / pts.length * .5) + ')'; tctx.beginPath(); tctx.arc(q.x, q.y, 7, 0, 6.3); tctx.fill(); });
    }
    async function connect(label) {
      if(denied||!foreground())return;
      dispose();
      const serial=generation;
      connecting=true;seenLayout=false;screenExpected=false;mediaRetries=0;
      setStatus(label || 'Connecting to laptop…');
      if(!window.Peer){try{await load('/vendor/peerjs.min.js');}catch(e){if(serial===generation)retry(e.message,false);return;}}
      if(serial!==generation)return;
      const broker=brokerFor(code);
      const current=peer=new Peer(undefined,peerOpts(broker));
      const valid=()=>serial===generation&&peer===current;
      warnTimer=setTimeout(()=>{if(valid())setStatus('Still trying to reach the '+brokerName(broker)+'…');},9000);
      phaseTimer=setTimeout(()=>{if(valid())retry('Can’t reach the connection service. Check the network or ask the laptop to start a fresh share.');},65000);
      current.on('call',call=>{
        if(!valid()||call.peer!==code||!activeConn?.open){try{call.close();}catch(_){}return;}
        dropMedia();activeCall=call;screenExpected=true;
        try{call.answer();}catch(_){setStatus('Could not accept screen video. Retry.');return;}
        watchMedia(serial);
        call.on('stream',st=>{
          if(!valid()||activeCall!==call)return;
          vid.srcObject=st;vid.style.display='block';map.parentElement.style.display='none';
          vid.play().catch(()=>{if(valid()&&activeCall===call){clearMedia();setStatus('Tap the video to play the shared screen, or tap Reconnect.',false);}});
        });
        const playing=()=>{
          if(!valid()||activeCall!==call)return;
          clearMedia();played=true;lastVideoTime=vid.currentTime||0;lastVideoProgress=Date.now();connecting=false;mediaRetries=0;retryCount=0;
          setStatus('Connected: showing the laptop screen',true);
        };
        vid.onplaying=playing;
        call.on('close',()=>{
          if(!valid()||activeCall!==call)return;
          activeCall=null;dropMedia();
          if(screenExpected){setStatus('Screen video disconnected. Trying again…');watchMedia(serial);}
          else setStatus('Screen sharing stopped. Gaze map only.',true);
        });
        call.on('error',()=>{if(valid()&&activeCall===call){dropMedia();setStatus('Screen video connection failed. Retrying…');watchMedia(serial);}});
      });
      current.on('open',()=>{
        if(!valid())return;clearPhase();
        setStatus('Connection service ready. Connecting to laptop…');
        let c;
        try{c=current.connect(code,{reliable:true});}catch(e){retry('Could not start laptop connection: '+reason(e));return;}
        activeConn=c;
        warnTimer=setTimeout(()=>{if(valid()&&!seenLayout)setStatus('Waiting for the laptop handshake…');},8000);
        phaseTimer=setTimeout(()=>{if(valid()&&!seenLayout)retry('Laptop handshake timed out. Keep the laptop share open and try the same Wi-Fi.');},25000);
        c.on('open',()=>{
          if(!valid()||activeConn!==c)return;
          try{c.send({t:'hello',token:deviceToken});}catch(_){retry('Could not send the pairing request.');return;}
          setStatus('Waiting for the laptop to accept this phone…');
          clearPhase();phaseTimer=setTimeout(()=>{if(valid()&&!seenLayout)retry('Laptop did not accept the pairing request. Check its screen and try again.');},65000);
        });
        c.on('data',m=>{
          if(!valid()||activeConn!==c||!m)return;
          lastContact=Date.now();
          if(m.t==='denied'){denied=true;retry('The laptop did not approve this phone.',false);return;}
          if(m.t==='l'){
            const first=!seenLayout;
            if(first){seenLayout=true;clearPhase();connecting=false;if(onConnected)try{onConnected();}catch(_){}}
            draw(m);
            if(typeof m.sharing==='boolean'){
              const changed=screenExpected!==m.sharing;screenExpected=m.sharing;
              if(screenExpected&&(first||changed)&&!vid.srcObject){setStatus('Laptop connected. Waiting for screen video…');watchMedia(serial);}
              if(!screenExpected&&(first||changed)){retryCount=0;dropMedia();setStatus('Connected: showing where the laptop user is looking',true);}
            }else if(first&&!vid.srcObject){retryCount=0;setStatus('Connected: showing where the laptop user is looking',true);}
          }else if(m.t==='g')gaze(m);
          else if(m.t==='c'&&onChat){try{onChat({text:m.text,from:m.from});}catch(_){}}
          else if(m.t==='s'){
            screenExpected=!!m.on;
            if(screenExpected){if(!vid.srcObject){setStatus('Laptop connected. Waiting for screen video…');watchMedia(serial);}}
            else{dropMedia();setStatus('Screen sharing stopped. Gaze map only.',true);}
          }else if(m.t==='media-error'){setStatus('Laptop could not start screen video. Retrying…');watchMedia(serial);}
        });
        c.on('close',()=>{if(valid()&&activeConn===c&&!denied)retry('Laptop disconnected. Trying again…');});
        c.on('error',e=>{if(valid()&&activeConn===c)retry('Laptop connection failed: '+reason(e));});
      });
      current.on('error',e=>{
        if(!valid())return;
        const t=reason(e);
        retry(t==='peer-unavailable'?'Laptop not found on '+brokerName(broker)+'. Check the code on the laptop.':'Connection problem: '+t);
      });
      current.on('disconnected',()=>{if(valid())retry('Connection service disconnected. Trying again…');});
    }
    // iOS freezes JavaScript/WebRTC when Safari or the installed web app is backgrounded.
    // Discard the old viewer completely, but retain the pairing code and approved device token.
    // The laptop's registration and capture remain untouched.
    function suspend(){
      if(suspended)return;
      suspended=true;dispose();
      if(!denied)setStatus('Paused while in background. Returning will reconnect.');
    }
    function resume(force=false){
      if(document.hidden)return;
      const wasSuspended=suspended, missedFreeze=Date.now()-lastTick>12000;
      suspended=false;lastTick=Date.now();
      if(!denied&&(wasSuspended||force||missedFreeze||(!connecting&&!retryTimer&&(!peer||peer.destroyed||peer.disconnected))))restart();
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else resume();});
    addEventListener('pagehide',suspend);
    addEventListener('pageshow',e=>resume(!!e.persisted&&!connecting));
    addEventListener('focus',()=>resume());
    addEventListener('online',()=>{if(!document.hidden&&!denied){suspended=false;restart('Network restored. Reconnecting…');}});
    addEventListener('offline',()=>{if(!document.hidden&&!denied){dispose();setStatus('Network offline. Waiting for connection…');}});
    // Safari may leave a zombie channel marked open after a lock or network change.
    // The host sends a layout heartbeat every 2s, so don't trust PeerJS's open flags alone.
    setInterval(()=>{
      const now=Date.now(), gap=now-lastTick;lastTick=now;
      if(document.hidden){suspend();return;}
      if(suspended){resume();return;}
      if(denied||window.navigator?.onLine===false)return;
      if(gap>12000){restart('App resumed. Reconnecting…');return;}
      if(seenLayout&&(!activeConn?.open||!peer||peer.destroyed||peer.disconnected||now-lastContact>12000)){
        restart('Laptop connection went quiet. Reconnecting…');return;
      }
      if(seenLayout&&screenExpected&&played&&vid.srcObject){
        const track=vid.srcObject.getVideoTracks?.()[0];
        if(vid.currentTime!==lastVideoTime){lastVideoTime=vid.currentTime;lastVideoProgress=now;}
        const unhealthy=vid.paused||track?.muted||track?.readyState==='ended';
        if(unhealthy){
          if(unhealthySince===null){unhealthySince=now;try{vid.play().catch(()=>{});}catch(_){}}
          else if(now-unhealthySince>6000&&now-lastVideoProgress>6000)restart('Screen video paused. Reconnecting…');
        }else unhealthySince=null;
      }
    },3000);

    addEventListener('resize', fit);
    if(document.hidden)suspend();else connect();
    return { sendChat(text) { text = String(text || '').slice(0, 2000); if (text && activeConn && activeConn.open) activeConn.send({ t: 'c', text }); } };
  }

  window.GaSync = { host, viewer, pairCode: params.get('pair'), newCode };
})();
