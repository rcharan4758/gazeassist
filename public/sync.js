// Laptop-to-phone gaze mirror over WebRTC (PeerJS). Gaze data goes peer to peer; the PeerJS broker only brokers the handshake.
(function () {
  const params = new URLSearchParams(location.search);
  const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';

  function peerOpts() {
    const o = {};
    if (params.get('ph')) { o.host = params.get('ph'); o.port = +params.get('pp') || 443; o.path = params.get('pa') || '/'; o.secure = params.get('ps') !== '0'; }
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
  async function host({ onStatus, getLayout }) {
    if (!window.Peer) await load('/vendor/peerjs.min.js');
    if (!window.qrcode) await load('/vendor/qrcode.js');
    const id = newCode();
    const peer = new Peer(id, peerOpts());
    let conn = null, lastG = 0, timer = null, url = '', stream = null, call = null;
    const startCall = () => { if (stream && conn && conn.open && !call) { call = peer.call(conn.peer, stream); call.on('close', () => { call = null; }); } };
    const sendRaw = m => { if (conn && conn.open) conn.send(m); };
    const sendLayout = () => { if (conn && conn.open) sendRaw(Object.assign({ t: 'l' }, getLayout())); };

    peer.on('open', () => {
      url = location.origin + location.pathname + '?pair=' + id + brokerQuery();
      const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
      onStatus({ state: 'waiting', id, url, svg: qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) });
    });
    peer.on('connection', c => {
      if (conn && conn.open) { c.on('open', () => c.close()); return; }   // one phone at a time
      conn = c;
      c.on('open', () => { onStatus({ state: 'connected', id, url }); sendLayout(); timer = setInterval(sendLayout, 2000); startCall(); });
      c.on('close', () => { conn = null; call = null; clearInterval(timer); onStatus({ state: 'waiting', id, url }); });
    });
    peer.on('error', e => onStatus({ state: 'error', message: e.type }));

    return {
      sendGaze(m) { const n = performance.now(); if (n - lastG < 66) return; lastG = n; sendRaw(Object.assign({ t: 'g' }, m)); },
      sendLayout,
      startShare(st) { stream = st; call = null; startCall(); st.getVideoTracks()[0].addEventListener('ended', () => this.stopShare()); },
      stopShare() { if (call) call.close(); call = null; if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; sendRaw({ t: 's', on: false }); },
      sharing() { return !!stream; },
      connected() { return !!(conn && conn.open); },
      close() { clearInterval(timer); try { peer.destroy(); } catch (_) {} },
    };
  }

  // ---------------- phone side ----------------
  function viewer(code) {
    const $ = s => document.querySelector(s);
    const vid = $('#vvideo'), map = $('#vmap'), dot = $('#vdot'), trail = $('#vtrail'), tctx = trail.getContext('2d'), status = $('#vstatus');
    let peer = null, layout = null, pts = [], blocksEl = new Map(), lastJSON = '', lastB = null, lastP = 0;
    const setStatus = (t, ok) => { status.textContent = t; status.className = ok ? 'ok' : ''; };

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
    async function connect() {
      setStatus('Connecting to laptop…');
      if (!window.Peer) { try { await load('/vendor/peerjs.min.js'); } catch (e) { setStatus(e.message); return; } }
      peer = new Peer(undefined, peerOpts());
      peer.on('call', c => {
        c.answer();
        c.on('stream', st => { vid.srcObject = st; vid.style.display = 'block'; vid.play().catch(() => {}); setStatus('Connected: showing the laptop screen', true); });
        c.on('close', () => { vid.style.display = 'none'; vid.srcObject = null; setStatus('Screen sharing stopped. Gaze map only.', true); });
      });
      peer.on('open', () => {
        const c = peer.connect(code, { reliable: true });
        c.on('open', () => setStatus('Connected: showing where the laptop user is looking', true));
        c.on('data', m => { if (m && m.t === 'l') draw(m); else if (m && m.t === 'g') gaze(m); else if (m && m.t === 's' && !m.on) { vid.style.display = 'none'; vid.srcObject = null; } });
        c.on('close', () => { setStatus('Disconnected. Reconnecting…'); retry(); });
      });
      peer.on('error', e => { setStatus(e.type === 'peer-unavailable' ? 'Laptop not found. Keep the pairing window open on the laptop.' : 'Connection problem: ' + e.type); retry(); });
    }
    let waiting = false;
    function retry() { if (waiting) return; waiting = true; try { peer.destroy(); } catch (_) {} setTimeout(() => { waiting = false; connect(); }, 3000); }
    addEventListener('resize', fit);
    connect();
  }

  window.GaSync = { host, viewer, pairCode: params.get('pair') };
})();
