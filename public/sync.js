// Laptop-to-phone gaze mirror over WebRTC (PeerJS). Gaze data goes peer to peer; the PeerJS broker only brokers the handshake.
(function () {
  const params = new URLSearchParams(location.search);
  const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';

  // Our own signaling broker (server/ in this repo, deployed separately -- see README).
  // The free public PeerJS broker (0.peerjs.com, PeerJS's default when no host is given) is a shared
  // community resource with no uptime guarantee: it can work fine one day and be flaky or overloaded
  // the next, with nothing in the app itself having changed. Once OWN_BROKER_HOST is set below, we use
  // our own server instead, so reliability no longer depends on a service outside our control.
  // Leave blank to fall back to the default public broker.
  const OWN_BROKER_HOST = ''; // e.g. 'gazeassist-broker.onrender.com'

  function peerOpts() {
    // Without a TURN relay, two devices behind NAT that can't reach each other directly (very common
    // when the phone is on cellular data rather than the same Wi-Fi as the laptop) will sit at
    // "connecting" forever: signaling succeeds but the actual peer connection never completes. STUN
    // alone only works when a direct/STUN-discoverable path exists. These are Open Relay Project's
    // free public TURN servers (metered.ca) as a fallback when a direct path isn't possible.
    const o = {
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
          { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
          { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
        ],
      },
    };
    if (params.get('ph')) { o.host = params.get('ph'); o.port = +params.get('pp') || 443; o.path = params.get('pa') || '/'; o.secure = params.get('ps') !== '0'; }
    else if (OWN_BROKER_HOST) { o.host = OWN_BROKER_HOST; o.port = 443; o.path = '/'; o.secure = true; }
    return o;
  }
  function brokerQuery() {
    return params.get('ph') ? '&ph=' + encodeURIComponent(params.get('ph')) + '&pp=' + (params.get('pp') || 443) + '&pa=' + encodeURIComponent(params.get('pa') || '/') + '&ps=' + (params.get('ps') || 1) : '';
  }
  function load(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });
  }
  function newCode() {
    const b = crypto.getRandomValues(new Uint8Array(8));
    return 'ga-' + [...b].map(x => ALPHA[x % ALPHA.length]).join('');
  }

  // ---------------- laptop side ----------------
  async function host({ onStatus, getLayout, id: fixedId, approve, viewerUrl, onChat }) {
    const asset = f => (location.protocol === 'file:' ? './vendor/' : '/vendor/') + f;
    if (!window.Peer) await load(asset('peerjs.min.js'));
    if (!window.qrcode) await load(asset('qrcode.js'));
    const id = fixedId || newCode();
    // Viewers are keyed by the device's own persistent token (not its PeerJS connection id, which is
    // random and different on every reconnect). This lets several different devices watch at once, while
    // the SAME device reconnecting (e.g. a phone waking from a long background freeze) replaces only its
    // own old, stale connection rather than being blocked by it or disturbing anyone else watching.
    const viewers = new Map();   // token -> { conn, call }
    let peer = null, lastG = 0, timer = null, url = '', stream = null, closed = false;
    const base = () => viewerUrl || location.origin + location.pathname;
    const openViewers = () => [...viewers.values()].filter(v => v.conn && v.conn.open);
    const sendRaw = m => { for (const v of openViewers()) v.conn.send(m); };
    const sendLayout = () => sendRaw(Object.assign({ t: 'l' }, getLayout()));
    const startCallFor = v => { if (stream && v.conn && v.conn.open && !v.call) { v.call = peer.call(v.conn.peer, stream); v.call.on('close', () => { v.call = null; }); } };
    const report = () => onStatus({ state: viewers.size ? 'connected' : 'waiting', id, url, count: viewers.size });

    function create(tries) {
      peer = new Peer(id, peerOpts());
      peer.on('open', () => {
        url = base() + (base().includes('?') ? '&' : '?') + 'pair=' + id + brokerQuery();
        const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
        onStatus({ state: 'waiting', id, url, svg: qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true }), count: 0 });
      });
      peer.on('connection', c => {
        let settled = false;
        c.on('data', async m => {
          if (!m) return;
          if (m.t === 'hello') {
            if (settled) return;
            settled = true;
            const tok = String(m.token || ('anon-' + Math.random()));
            let ok = true;
            try { ok = approve ? await approve(tok) : true; } catch (_) { ok = false; }
            if (!ok) { try { c.send({ t: 'denied' }); } catch (_) {} setTimeout(() => c.close(), 300); return; }
            const old = viewers.get(tok);
            if (old) { if (old.call) try { old.call.close(); } catch (_) {} if (old.conn && old.conn !== c) try { old.conn.close(); } catch (_) {} }
            const v = { conn: c, call: null };
            viewers.set(tok, v);
            report(); sendLayout(); clearInterval(timer); timer = setInterval(sendLayout, 2000); startCallFor(v);
            return;
          }
          // Everything else only counts once this connection has been through the hello/approve handshake.
          if (!settled) return;
          if (m.t === 'c') {
            const text = String(m.text || '').slice(0, 2000);
            if (!text) return;
            if (onChat) try { onChat({ text, from: 'phone' }); } catch (_) {}
            for (const v of openViewers()) if (v.conn !== c) v.conn.send({ t: 'c', text, from: 'phone' });   // relay to any other connected devices too
          }
        });
        c.on('close', () => {
          for (const [tok, v] of viewers) if (v.conn === c) { viewers.delete(tok); break; }
          if (!closed) { if (!viewers.size) clearInterval(timer); report(); }
        });
      });
      peer.on('error', e => {
        if (e.type === 'unavailable-id' && fixedId && tries < 10 && !closed) {   // a stale registration from the last run; wait for the broker to drop it
          onStatus({ state: 'starting', message: 'Waiting for the previous session to clear…' });
          try { peer.destroy(); } catch (_) {}
          setTimeout(() => create(tries + 1), 3000);
        } else onStatus({ state: 'error', message: e.type });
      });
    }
    create(0);

    return {
      sendGaze(m) { const n = performance.now(); if (n - lastG < 66) return; lastG = n; sendRaw(Object.assign({ t: 'g' }, m)); },
      sendLayout,
      sendChat(text) { text = String(text || '').slice(0, 2000); if (text) sendRaw({ t: 'c', text, from: 'laptop' }); },
      startShare(st) { stream = st; for (const v of viewers.values()) startCallFor(v); st.getVideoTracks()[0].addEventListener('ended', () => this.stopShare()); },
      stopShare() { for (const v of viewers.values()) if (v.call) try { v.call.close(); } catch (_) {} if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; sendRaw({ t: 's', on: false }); },
      sharing() { return !!stream; },
      connected() { return openViewers().length > 0; },
      viewerCount() { return openViewers().length; },
      disconnectPhone() { for (const v of viewers.values()) try { v.conn.close(); } catch (_) {} },
      close() { closed = true; clearInterval(timer); try { peer.destroy(); } catch (_) {} },
    };
  }

  // A random id kept on this phone, so the laptop can recognise a phone it already approved.
  function token() {
    try { let t = localStorage.getItem('ga-token'); if (!t) { t = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('ga-token', t); } return t; }
    catch (_) { return 'anon'; }
  }

  // ---------------- phone side ----------------
  function viewer(code, { onChat } = {}) {
    const $ = s => document.querySelector(s);
    const vid = $('#vvideo'), map = $('#vmap'), dot = $('#vdot'), trail = $('#vtrail'), tctx = trail.getContext('2d'), status = $('#vstatus'), reconnBtn = $('#vReconnect');
    let denied = false, seenLayout = false, activeConn = null;
    let peer = null, layout = null, pts = [], blocksEl = new Map(), lastJSON = '', lastB = null, lastP = 0;
    const setStatus = (t, ok) => { status.textContent = t; status.className = ok ? 'ok' : ''; if (reconnBtn) reconnBtn.style.display = ok ? 'none' : ''; };
    if (reconnBtn) reconnBtn.onclick = () => { waiting = false; try { peer && peer.destroy(); } catch (_) {} connect('Reconnecting\u2026'); };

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
      seenLayout = false;
      setStatus(label || 'Connecting to laptop…');
      if (!window.Peer) { try { await load('/vendor/peerjs.min.js'); } catch (e) { setStatus(e.message); return; } }
      peer = new Peer(undefined, peerOpts());
      // If the connection service itself never responds (some networks silently block it rather than
      // refusing outright), PeerJS can sit forever with no 'open' and no 'error' event, leaving this
      // page stuck on "Connecting…" with no feedback at all. Two stages, not one: say something early
      // for reassurance, but don't actually tear down and restart the attempt until it's had a genuinely
      // long time to fail on its own — a normal connection can just take longer than a few seconds on
      // some networks, and restarting it mid-handshake would kill a connection that was about to work.
      const stallMsg = setTimeout(() => {
        setStatus('Still trying to reach the connection service\u2026 this can take a little while on some networks.');
      }, 9000);
      const stallRetry = setTimeout(() => {
        setStatus('Can\u2019t reach the connection service. If this keeps happening, try switching the phone between Wi-Fi and cellular data \u2014 some networks block it.');
        retry();
      }, 30000);
      const clearStall = () => { clearTimeout(stallMsg); clearTimeout(stallRetry); };
      peer.on('call', c => {
        c.answer();
        c.on('stream', st => { vid.srcObject = st; vid.style.display = 'block'; map.parentElement.style.display = 'none'; vid.play().catch(() => {}); setStatus('Connected: showing the laptop screen', true); });
        c.on('close', () => { vid.style.display = 'none'; map.parentElement.style.display = ''; vid.srcObject = null; setStatus('Screen sharing stopped. Gaze map only.', true); });
      });
      peer.on('open', () => {
        clearStall();
        const c = peer.connect(code, { reliable: true });
        activeConn = c;
        c.on('open', () => { c.send({ t: 'hello', token: token() }); setStatus('Waiting for the laptop to approve this phone…'); });
        c.on('data', m => { if (m && m.t === 'denied') { denied = true; setStatus('The laptop did not approve this phone.'); return; } if (m && m.t === 'l') { if (!seenLayout) { seenLayout = true; setStatus('Connected: showing where the laptop user is looking', true); } draw(m); } else if (m && m.t === 'g') gaze(m); else if (m && m.t === 'c') { if (onChat) try { onChat({ text: m.text, from: m.from }); } catch (_) {} } else if (m && m.t === 's' && !m.on) { vid.style.display = 'none'; map.parentElement.style.display = ''; vid.srcObject = null; } });
        c.on('close', () => { if (activeConn === c) activeConn = null; if (denied) return; setStatus('Disconnected. Reconnecting…'); retry(); });
      });
      peer.on('error', e => { clearStall(); setStatus(e.type === 'peer-unavailable' ? 'Laptop not found. Keep the pairing window open on the laptop.' : 'Connection problem: ' + e.type); retry(); });
    }
    let waiting = false;
    function retry() { if (waiting) return; waiting = true; try { peer.destroy(); } catch (_) {} setTimeout(() => { waiting = false; connect(); }, 3000); }

    // iOS (and most mobile browsers) freeze a backgrounded tab's connections. There is no reliable
    // "connection dropped" event for that case, so instead: whenever the page becomes visible again,
    // force a fresh connection. A stale-but-still-open peer looks fine to the code but carries no live media.
    let lastHidden = 0;
    function resume() {
      if (!document.hidden) {
        const wasBackgroundedAWhile = lastHidden && (Date.now() - lastHidden) > 2000;
        if (wasBackgroundedAWhile || !peer || peer.destroyed || peer.disconnected) {
          setStatus('Reconnecting…');
          try { peer && peer.destroy(); } catch (_) {}
          waiting = false; connect();
        }
      } else lastHidden = Date.now();
    }
    document.addEventListener('visibilitychange', resume);
    addEventListener('pageshow', resume);
    addEventListener('focus', resume);

    addEventListener('resize', fit);
    connect();
    return { sendChat(text) { text = String(text || '').slice(0, 2000); if (text && activeConn && activeConn.open) activeConn.send({ t: 'c', text }); } };
  }

  window.GaSync = { host, viewer, pairCode: params.get('pair'), newCode };
})();
