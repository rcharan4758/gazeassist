(() => {
  const $ = s => document.querySelector(s);

  // ---------- "float" a chat box into its own always-on-top window (desktop Chrome/Edge only), so it
  // stays visible across other tabs and other apps, not just scrolled content on this page ----------
  function makeFloater(elId, anchorId, tabId, onToggle) {
    let pipWin = null;
    return async function toggle() {
      if (pipWin) { pipWin.close(); return; }   // pagehide below does the actual cleanup
      if (!('documentPictureInPicture' in window)) {
        alert('Floating the chat needs desktop Chrome or Edge \u2014 this browser or device can\u2019t do it.');
        return;
      }
      const el = document.getElementById(elId), anchor = document.getElementById(anchorId), tabBtn = document.getElementById(tabId);
      try { pipWin = await documentPictureInPicture.requestWindow({ width: 300, height: 420 }); }
      catch (e) { pipWin = null; return; }   // user dismissed the permission/picker
      const style = document.querySelector('style');
      if (style) pipWin.document.head.append(style.cloneNode(true));
      Object.assign(pipWin.document.body.style, { margin: '0', background: '#0f1115' });
      el.classList.add('chat-pip'); el.classList.remove('min'); el.style.display = 'flex';
      if (tabBtn) tabBtn.style.display = 'none';
      if (onToggle) onToggle(false);
      pipWin.document.body.append(el);
      pipWin.addEventListener('pagehide', () => {
        pipWin = null;
        el.classList.remove('chat-pip');
        anchor.insertAdjacentElement('afterend', el);
        if (tabBtn) tabBtn.style.display = '';
        if (onToggle) onToggle(true);
      }, { once: true });
    };
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  // A home-screen PWA can be relaunched at / rather than its last QR route.
  // Remember only a successful same-origin pairing, and offer an explicit resume action.
  const lastPairKey='ga-last-viewer';
  function rememberPair(){
    try{localStorage.setItem(lastPairKey,JSON.stringify({url:location.href,at:Date.now()}));}catch(_){}
  }
  function forgetPair(){try{localStorage.removeItem(lastPairKey);}catch(_){}}
  if (GaSync.pairCode) {
    document.body.classList.add('viewer-mode');
    let vChatOpen = false, vChatMin = false, vUnread = 0;
    // Captured once, not re-looked-up each call — see the note by the laptop-side chat code for why.
    const vchatEl = $('#vchat'), vchatMsgsEl = $('#vchatMsgs'), vchatInputEl = $('#vchatInput'), vchatUnreadEl = $('#vchatUnread'), vchatTabEl = $('#vchatTab');
    function vAddMsg(text, mine) {
      const d = document.createElement('div'); d.className = 'cm ' + (mine ? 'me' : 'them'); d.textContent = text;
      vchatMsgsEl.append(d); vchatMsgsEl.scrollTop = vchatMsgsEl.scrollHeight;
    }
    const vlink = GaSync.viewer(GaSync.pairCode, {
      onConnected:rememberPair,
      onChat({ text }) {
        vAddMsg(text, false);
        if (!vChatOpen || vChatMin) { vUnread++; vchatUnreadEl.style.display = 'inline-flex'; vchatUnreadEl.textContent = vUnread; }
      }
    });
    $('#vLeave').onclick=()=>{forgetPair();location.href=location.origin+location.pathname;};
    $('#vbChat').onclick = () => {
      vChatOpen = !vChatOpen;
      if (vChatOpen) { vChatMin = false; vchatEl.classList.remove('min'); vchatTabEl.textContent = '\u203a'; }
      vchatEl.style.display = vChatOpen ? 'flex' : 'none';
      if (vChatOpen) { vUnread = 0; vchatUnreadEl.style.display = 'none'; vchatInputEl.focus(); }
    };
    function vSend() {
      const v = vchatInputEl.value.trim(); if (!v) return;
      vlink.sendChat(v); vAddMsg(v, true); vchatInputEl.value = '';
    }
    $('#vchatSend').onclick = vSend;
    vchatInputEl.addEventListener('keydown', e => { if (e.key === 'Enter') vSend(); });
    $('#vchatClose').onclick = () => { vChatOpen = false; vchatEl.style.display = 'none'; };
    vchatTabEl.onclick = () => {
      vChatMin = !vChatMin;
      vchatEl.classList.toggle('min', vChatMin);
      vchatTabEl.textContent = vChatMin ? '\u2039' : '\u203a';
      if (!vChatMin) { vUnread = 0; vchatUnreadEl.style.display = 'none'; vchatInputEl.focus(); }
    };
    $('#vchatFloat').onclick = makeFloater('vchat', 'vchatAnchor', 'vchatTab', () => { vChatMin = false; });
    return;
  }

  try {
    const saved=JSON.parse(localStorage.getItem(lastPairKey)||'null');
    const url=saved&&new URL(saved.url);
    if(url&&url.origin===location.origin&&Date.now()-saved.at<12*60*60*1000&&/^[a-zA-Z0-9_-]{4,64}$/.test(url.searchParams.get('pair')||'')){
      $('#resumePair').style.display='';$('#resumePair').onclick=()=>{location.href=url.href;};
      $('#forgetPair').style.display='';$('#forgetPair').onclick=()=>{forgetPair();$('#resumePair').style.display='none';$('#forgetPair').style.display='none';};
    } else if(saved)forgetPair();
  } catch(_){forgetPair();}

  // ---------- scan a QR code with the camera, instead of the system Camera app ----------
  let scanStream = null, scanTimer = null;
  async function startScan() {
    $('#scan').style.display = 'block'; $('#scanMsg').textContent = 'Point your camera at the QR code on the laptop';
    try {
      if (!window.jsQR) await loadScript('/vendor/jsQR.js');
      scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
      const v = $('#scanVid'); v.srcObject = scanStream; await v.play().catch(() => {});
      const canvas = $('#scanCanvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
      scanTimer = setInterval(() => {
        if (!v.videoWidth) return;
        canvas.width = v.videoWidth; canvas.height = v.videoHeight;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height);
        if (code && /^https?:\/\//i.test(code.data)) { const u = new URL(code.data); if (/^[A-Za-z0-9_-]{4,64}$/.test(u.searchParams.get('pair') || '')) { stopScan(); location.href = u.href; } }
      }, 200);
    } catch (e) {
      $('#scanMsg').textContent = 'Could not open the camera: ' + e.message;
    }
  }
  function stopScan() {
    clearInterval(scanTimer); scanTimer = null;
    if (scanStream) scanStream.getTracks().forEach(t => t.stop()); scanStream = null;
    $('#scan').style.display = 'none';
  }
  $('#bScan').onclick = startScan;
  $('#scanClose').onclick = stopScan;
  const { isQuestion, smooth, DwellTracker, speechStats } = GazeLogic;
  const state = { listening: false, gaze: false, calibrated: false, points: [], busy: false, lastAsked: new Map() };
  const dwell = new DwellTracker({ dwellMs: 1200, graceMs: 300 });
  let rec = null, blocks = 0;
  const spoken = [];            // [{text, t}] transcript with timestamps
  const attention = new Map();  // block id -> ms of gaze
  let lastSample = 0, heatOn = false;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pill = (id, on, text) => { const p = $(id); p.classList.toggle('live', on); p.lastElementChild.textContent = text; };

  // ---------- blocks ----------
  function addBlock(container, text, { question = false, top = false } = {}) {
    const el = document.createElement('div');
    el.className = 'card block' + (question ? ' q' : '');
    el.dataset.block = String(++blocks);
    el.innerHTML = '<p>' + esc(text) + '</p><div class="bar"></div>';
    el.addEventListener('click', () => ask(text, el));
    top ? container.prepend(el) : container.append(el);
    return el;
  }
  function recentContext() {
    return [...document.querySelectorAll('#tr .block p')].slice(0, 6).map(p => p.textContent).reverse().join('\n');
  }

  // ---------- asking ----------
  async function ask(text, el) {
    text = text.trim();
    if (!text) return;
    const key = text.slice(0, 120), now = Date.now();
    if (state.lastAsked.has(key) && now - state.lastAsked.get(key) < 20000) return; // cooldown per block
    state.lastAsked.set(key, now);
    const card = document.createElement('div');
    card.className = 'card ans';
    card.innerHTML = '<div class="qq">' + esc(text.length > 160 ? text.slice(0, 160) + '…' : text) + '</div><div class="aa tiny">Thinking…</div>';
    $('#out').prepend(card);
    try {
      const r = await fetch('/api/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode: $('#mode').value, context: recentContext() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Request failed');
      card.querySelector('.aa').className = 'aa'; card.querySelector('.aa').textContent = j.answer;
    } catch (e) {
      card.classList.add('err'); card.querySelector('.aa').textContent = e.message;
      state.lastAsked.delete(key);
    }
  }

  // ---------- speech ----------
  function startListening() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { alert('Speech recognition needs Chrome or Edge.'); return; }
    rec = new SR(); rec.continuous = true; rec.interimResults = false; rec.lang = 'en-US';
    rec.onresult = ev => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (!ev.results[i].isFinal) continue;
        const t = ev.results[i][0].transcript.trim();
        if (!t) continue;
        $('#trEmpty')?.remove();
        spoken.push({ text: t, t: Date.now() });
        const q = isQuestion(t);
        const el = addBlock($('#tr'), t, { question: q, top: true });
        if (q && $('#autoQ').checked) ask(t, el);
      }
    };
    rec.onerror = e => { if (e.error === 'not-allowed') stopListening(); };
    rec.onend = () => { if (state.listening) try { rec.start(); } catch (_) {} };
    try { rec.start(); } catch (_) {}
    state.listening = true; $('#bMic').textContent = 'Stop listening'; $('#bMic').classList.remove('pri'); $('#bMic').classList.add('on');
    pill('#micP', true, 'mic listening');
  }
  function stopListening() {
    state.listening = false; try { rec && rec.stop(); } catch (_) {}
    $('#bMic').textContent = 'Start listening'; $('#bMic').classList.add('pri'); $('#bMic').classList.remove('on');
    pill('#micP', false, 'mic off');
  }
  $('#bMic').onclick = () => state.listening ? stopListening() : startListening();

  // ---------- gaze ----------
  function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); }); }

  async function startGaze() {
    $('#bGaze').disabled = true; $('#bGaze').textContent = 'Starting camera…';
    try {
      if (!window.webgazer) await loadScript('/vendor/webgazer.js');
      webgazer.params.faceMeshSolutionPath = '/vendor/mediapipe/face_mesh';
      webgazer.params.showVideoPreview = true;
      webgazer.saveDataAcrossSessions = false;
      await webgazer.setRegression('ridge').setGazeListener(onGaze).begin();
      webgazer.showVideoPreview(true).showPredictionPoints(false).showFaceOverlay(false).showFaceFeedbackBox(false);
      const v = document.getElementById('webgazerVideoContainer');
      if (v) Object.assign(v.style, { position: 'fixed', right: '10px', bottom: '10px', left: 'auto', top: 'auto', width: '160px', height: '120px', zIndex: 30, borderRadius: '10px', overflow: 'hidden' });
      state.gaze = true; pill('#camP', true, 'camera on'); $('#bGaze').textContent = 'Turn off gaze'; $('#bGaze').classList.add('on'); $('#bCal').disabled = false;
      calibrate();
    } catch (e) {
      alert('Gaze could not start: ' + e.message + '\nCamera permission is needed, and the page must be served over https or localhost.');
      $('#bGaze').textContent = 'Turn on gaze';
    }
    $('#bGaze').disabled = false;
  }
  function stopGaze() {
    try { webgazer.pause(); webgazer.end(); } catch (_) {}
    document.getElementById('webgazerVideoContainer')?.remove();
    state.gaze = false; state.points = []; dwell.reset(); $('#dot').style.display = 'none';
    pill('#camP', false, 'camera off'); $('#bGaze').textContent = 'Turn on gaze'; $('#bGaze').classList.remove('on'); $('#bCal').disabled = true;
    document.querySelectorAll('.block.gz').forEach(b => { b.classList.remove('gz'); b.querySelector('.bar').style.width = '0'; });
  }
  $('#bGaze').onclick = () => state.gaze ? stopGaze() : startGaze();

  function onGaze(data) {
    if (!data || document.getElementById('cal').style.display === 'block') return;
    handlePoint(data.x, data.y);
  }
  function handlePoint(x, y) {
    state.points.push({ x, y }); if (state.points.length > 40) state.points.shift();
    const p = smooth(state.points, 8); if (!p) return;
    const dot = $('#dot'); dot.style.display = 'block'; dot.style.left = p.x + 'px'; dot.style.top = p.y + 'px';
    const hit = document.elementFromPoint(p.x, p.y);
    const blk = hit && hit.closest && hit.closest('[data-block]');
    const nowMs = performance.now(), dt = lastSample ? Math.min(250, nowMs - lastSample) : 0; lastSample = nowMs;
    if (blk && dt) attention.set(blk.dataset.block, (attention.get(blk.dataset.block) || 0) + dt);
    if (heatOn) paintHeat(p.x, p.y);
    const r = dwell.update(blk ? blk.dataset.block : null, performance.now());
    document.querySelectorAll('.block.gz').forEach(b => { if (b !== blk) { b.classList.remove('gz'); b.querySelector('.bar').style.width = '0'; } });
    if (blk) { blk.classList.add('gz'); blk.querySelector('.bar').style.width = (r.progress * 100) + '%'; }
    if (r.fire && blk && $('#autoG').checked) ask(blk.querySelector('p').textContent, blk);
    if (link) link.sendGaze({ x: +(p.x / innerWidth).toFixed(4), y: +(p.y / innerHeight).toFixed(4), b: blk ? blk.dataset.block : null, p: +r.progress.toFixed(2) });
  }
  addEventListener('mousemove', e => { if ($('#mouseG').checked) handlePoint(e.clientX, e.clientY); });

  // ---------- phone mirror ----------
  let link = null, linkPromise = null, linkGeneration = 0, capturePending = false, layoutTimer = 0, chatOpen = false, chatMin = false, chatUnread = 0;

  // ---------- chat with whoever's paired (works for both the "me" who shared and whoever's watching) ----------
  // Element references are captured once here, not re-looked-up via document.querySelector each time:
  // once "Float" moves this box into its own window, it lives in a different document, and a fresh
  // querySelector against the main page would no longer find it. The element objects themselves keep
  // working wherever they currently live, so holding onto these references is what makes float work.
  const chatEl = $('#chat'), chatMsgsEl = $('#chatMsgs'), chatInputEl = $('#chatInput'), chatUnreadEl = $('#chatUnread'), chatTabEl = $('#chatTab');
  function addChatMsg(text, mine) {
    const d = document.createElement('div'); d.className = 'cm ' + (mine ? 'me' : 'them'); d.textContent = text;
    chatMsgsEl.append(d); chatMsgsEl.scrollTop = chatMsgsEl.scrollHeight;
  }
  function onChat({ text }) {
    addChatMsg(text, false);
    if (!chatOpen || chatMin) { chatUnread++; chatUnreadEl.style.display = 'inline-flex'; chatUnreadEl.textContent = chatUnread; }
  }
  function openChat() {
    chatOpen = true; chatMin = false; chatUnread = 0; chatUnreadEl.style.display = 'none';
    chatEl.classList.remove('min'); chatTabEl.textContent = '\u203a';
    chatEl.style.display = 'flex'; chatInputEl.focus();
  }
  $('#bChat').onclick = () => { if (chatEl.style.display === 'flex') { chatOpen = false; chatEl.style.display = 'none'; } else openChat(); };
  $('#chatClose').onclick = () => { chatOpen = false; chatEl.style.display = 'none'; };
  chatTabEl.onclick = () => {
    chatMin = !chatMin;
    chatEl.classList.toggle('min', chatMin);
    chatTabEl.textContent = chatMin ? '\u2039' : '\u203a';
    if (!chatMin) { chatUnread = 0; chatUnreadEl.style.display = 'none'; chatInputEl.focus(); }
  };
  $('#chatFloat').onclick = makeFloater('chat', 'chatAnchor', 'chatTab', () => { chatMin = false; });
  function sendChatFromInput() {
    const v = chatInputEl.value.trim(); if (!v) return;
    if (!link) { alert('Pair or start sharing first so there\u2019s someone to chat with.'); return; }
    link.sendChat(v); addChatMsg(v, true); chatInputEl.value = '';
  }
  $('#chatSend').onclick = sendChatFromInput;
  chatInputEl.addEventListener('keydown', e => { if (e.key === 'Enter') sendChatFromInput(); });
  function getLayout() {
    const W = innerWidth, H = innerHeight, out = [];
    document.querySelectorAll('[data-block]').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > H || r.width < 4) return;
      const x = Math.max(0, r.left), y = Math.max(0, r.top), w = Math.min(W, r.right) - x, h = Math.min(H, r.bottom) - y;
      out.push({ id: el.dataset.block, x: +(x / W).toFixed(4), y: +(y / H).toFixed(4), w: +(w / W).toFixed(4), h: +(h / H).toFixed(4), l: el.querySelector('p').textContent.slice(0, 40), q: el.classList.contains('q') });
    });
    return { vw: W, vh: H, blocks: out };
  }
  const pushLayout = () => { if (link && link.connected()) { clearTimeout(layoutTimer); layoutTimer = setTimeout(() => link.sendLayout(), 120); } };
  addEventListener('scroll', pushLayout, true); addEventListener('resize', pushLayout);
  new MutationObserver(pushLayout).observe(document.querySelector('main'), { childList: true, subtree: true });
  function pairUI(st) {
    const n=st.count||0, registered=!!st.id&&!!st.url;
    if(st.svg)$('#pqr').innerHTML=st.svg;
    else if(!registered)$('#pqr').replaceChildren();
    const msg=st.state==='connected' ? n+(n===1?' device connected':' devices connected')+'. You can add more, or close this window.'
      :st.state==='starting'?(st.message||'Starting pairing…')
      :st.state==='error'?'Pairing problem: '+st.message
      :'Scan with a camera, or type the code on another device and tap Join.';
    $('#pst').textContent=msg;
    $('#pcodeBare').innerHTML=registered?('Code: <b>'+esc(st.id)+'</b>'):'';
    $('#pcode').textContent=registered?st.url:'';
    pill('#camP',state.gaze,state.gaze?'camera on':'camera off');
    $('#bPair').classList.toggle('on',st.state==='connected');
    $('#badge').style.display='block';
    $('#badgeCode').textContent=registered?st.id:'Not ready';
    $('#badgeStatus').textContent=st.state==='connected'?n+(n===1?' device connected':' devices connected')
      :st.state==='waiting'?'Waiting for a device · '+(st.broker||'broker ready'):msg;
    if(st.state==='error'&&!registered){if(link){link.close();link=null;}$('#bShare').textContent='Start screen share';$('#bShare').classList.remove('on');}
  }
  async function ensureLink() {
    if(link)return link;
    if(linkPromise)return linkPromise;
    const g=linkGeneration;
    linkPromise=GaSync.host({onStatus: st=>{if(g===linkGeneration)pairUI(st);},getLayout,onChat})
      .then(l=>{if(g!==linkGeneration){l.close();throw new Error('Pairing cancelled');}link=l;return l;})
      .finally(()=>{if(g===linkGeneration)linkPromise=null;});
    return linkPromise;
  }
  $('#bPair').onclick=async()=>{
    $('#pair').style.display='flex';
    try{await ensureLink();}catch(e){pairUI({state:'error',message:e.message});}
  };

  // Join using a plain broker-aware code or preserve all broker details in a pasted full link.
  function joinUrl(v) {
    v=v.trim();if(!v)return null;
    if(/^https?:\/\//i.test(v)){
      try{const u=new URL(v);return /^[A-Za-z0-9_-]{4,64}$/.test(u.searchParams.get('pair')||'')?u.href:null;}catch(_){return null;}
    }
    if(!/^[A-Za-z0-9_-]{4,64}$/.test(v))return null;
    const u=new URL(location.href);u.searchParams.set('pair',v.toLowerCase());
    return u.href;
  }
  $('#bJoin').onclick=()=>{
    const url=joinUrl($('#joinCode').value);
    if(!url){alert('Enter the pairing code shown on the laptop, or paste its full link.');return;}
    location.href=url;
  };
  $('#joinCode').addEventListener('keydown',e=>{if(e.key==='Enter')$('#bJoin').click();});
  $('#bShare').onclick=async()=>{
    if(capturePending)return;
    if(link&&link.sharing()){link.stopShare();$('#bShare').textContent='Start screen share';$('#bShare').classList.remove('on');return;}
    if(!navigator.mediaDevices?.getDisplayMedia){alert('Use desktop Chrome, Edge or Firefox over HTTPS to share the screen.');return;}
    let st;capturePending=true;const g=linkGeneration;
    try{
      st=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:15},audio:false});
      if(g!==linkGeneration){st.getTracks().forEach(t=>t.stop());return;}
      const l=await ensureLink();
      if(g!==linkGeneration){st.getTracks().forEach(t=>t.stop());return;}
      l.startShare(st);
      $('#bShare').textContent='Stop sharing';$('#bShare').classList.add('on');
      st.getVideoTracks()[0].addEventListener('ended',()=>{$('#bShare').textContent='Start screen share';$('#bShare').classList.remove('on');},{once:true});
    }catch(e){
      if(st)st.getTracks().forEach(t=>t.stop());
      if(g===linkGeneration&&e.name!=='NotAllowedError')pairUI({state:'error',message:e.message});
    }finally{capturePending=false;}
  };
  $('#pclose').onclick = () => { $('#pair').style.display = 'none'; };
  $('#pstop').onclick = () => { stopLink(); };
  function stopLink() {
    linkGeneration++;linkPromise=null;if(link)link.close();link=null; $('#pair').style.display = 'none'; $('#badge').style.display = 'none';
    $('#bPair').classList.remove('on'); $('#bShare').textContent = 'Start screen share'; $('#bShare').classList.remove('on');
  }
  $('#badgeShow').onclick = () => { $('#pair').style.display = 'flex'; };
  $('#badgeStop').onclick = () => { stopLink(); };

  // ---------- what am I watching: heatmap + per-block attention ----------
  const heat = $('#heat'), hctx = heat.getContext('2d');
  function sizeHeat() { heat.width = innerWidth; heat.height = innerHeight; }
  addEventListener('resize', () => { if (heatOn) sizeHeat(); });
  function paintHeat(x, y) {
    const g = hctx.createRadialGradient(x, y, 0, x, y, 46);
    g.addColorStop(0, 'rgba(255,70,40,.10)'); g.addColorStop(1, 'rgba(255,70,40,0)');
    hctx.fillStyle = g; hctx.fillRect(x - 46, y - 46, 92, 92);
  }
  $('#bHeat').onclick = () => {
    heatOn = !heatOn; heat.style.display = heatOn ? 'block' : 'none'; $('#bHeat').classList.toggle('on', heatOn);
    if (heatOn) { sizeHeat(); hctx.clearRect(0, 0, heat.width, heat.height); if (!state.gaze) alert('Turn on gaze first; the heatmap draws where you look.'); }
  };
  setInterval(() => {
    if (!attention.size) return;
    const rows = [...attention].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, ms]) => {
      const el = document.querySelector('[data-block="' + id + '"] p'); if (!el) return '';
      const t = el.textContent; return '<div class="tiny"><b>' + (ms / 1000).toFixed(1) + 's</b> ' + esc(t.length > 90 ? t.slice(0, 90) + '…' : t) + '</div>';
    }).join('');
    $('#att').innerHTML = '<div class="tiny" style="margin-bottom:4px">Where your eyes spent time (top blocks)</div>' + rows;
  }, 1000);

  // ---------- am I making sense ----------
  $('#bSense').onclick = async () => {
    if (spoken.length < 2) { alert('Say a few sentences first (start listening), then check.'); return; }
    const st = speechStats(spoken);
    const full = spoken.map(b => b.text).join(' ');
    const text = full.length > 1900 ? full.slice(-1900) : full;
    const card = document.createElement('div'); card.className = 'card ans';
    const pace = st.wpm == null ? 'n/a' : st.wpm + ' wpm (rough)';
    card.innerHTML = '<div class="qq">Speech check: ' + st.words + ' words, ' + st.fillers + ' possible filler words (' + st.fillerRate + '%), average sentence ' + st.avgSentence + ' words, pace ' + pace + '</div><div class="aa tiny">Reading it…</div>';
    $('#out').prepend(card);
    try {
      const r = await fetch('/api/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, mode: 'coherence' }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Request failed');
      card.querySelector('.aa').className = 'aa'; card.querySelector('.aa').textContent = j.answer;
    } catch (e) { card.classList.add('err'); card.querySelector('.aa').textContent = e.message; }
  };

  // ---------- calibration: click each dot 5 times, WebGazer learns from clicks ----------
  function calibrate() {
    const cal = $('#cal'), pts = [[10, 12], [50, 12], [90, 12], [10, 50], [50, 50], [90, 50], [10, 88], [50, 88], [90, 88]];
    cal.querySelectorAll('.cp').forEach(e => e.remove());
    cal.style.display = 'block'; let done = 0;
    $('#calMsg').innerHTML = '<h2 style="color:#e8eaf0">Calibration</h2><p>Look at each dot and click it 5 times. Keep your head fairly still and your face lit. Press Esc to skip.</p>';
    pts.forEach(([x, y]) => {
      const b = document.createElement('button'); b.className = 'cp'; b.style.left = x + 'vw'; b.style.top = y + 'vh'; let n = 0; b.textContent = '5';
      b.onclick = () => { n++; b.textContent = String(5 - n); b.style.opacity = String(.35 + n * .13); if (n >= 5) { b.classList.add('done'); b.disabled = true; b.textContent = ''; if (++done === pts.length) { cal.style.display = 'none'; state.calibrated = true; } } };
      cal.append(b);
    });
  }
  $('#bCal').onclick = calibrate;
  addEventListener('keydown', e => { if (e.key === 'Escape') $('#cal').style.display = 'none'; });

  // ---------- notes ----------
  $('#bBlocks').onclick = () => {
    const nb = $('#nb'); nb.innerHTML = '';
    $('#paste').value.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean).slice(0, 40).forEach(t => addBlock(nb, t, { question: isQuestion(t) }));
  };
  $('#bClear').onclick = () => { spoken.length = 0; attention.clear(); $('#att').innerHTML = '<div class="tiny">Attention resets here.</div>'; hctx.clearRect(0, 0, heat.width, heat.height); $('#nb').innerHTML = ''; $('#tr').innerHTML = ''; $('#out').innerHTML = ''; $('#paste').value = ''; state.lastAsked.clear(); };

})();
