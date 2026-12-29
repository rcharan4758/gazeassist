(() => {
  const $ = s => document.querySelector(s);
  const { isQuestion, smooth, DwellTracker } = GazeLogic;
  const state = { listening: false, gaze: false, calibrated: false, points: [], busy: false, lastAsked: new Map() };
  const dwell = new DwellTracker({ dwellMs: 1200, graceMs: 300 });
  let rec = null, blocks = 0;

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
    state.points.push({ x: data.x, y: data.y }); if (state.points.length > 40) state.points.shift();
    const p = smooth(state.points, 8); if (!p) return;
    const dot = $('#dot'); dot.style.display = 'block'; dot.style.left = p.x + 'px'; dot.style.top = p.y + 'px';
    const hit = document.elementFromPoint(p.x, p.y);
    const blk = hit && hit.closest && hit.closest('[data-block]');
    const r = dwell.update(blk ? blk.dataset.block : null, performance.now());
    document.querySelectorAll('.block.gz').forEach(b => { if (b !== blk) { b.classList.remove('gz'); b.querySelector('.bar').style.width = '0'; } });
    if (blk) { blk.classList.add('gz'); blk.querySelector('.bar').style.width = (r.progress * 100) + '%'; }
    if (r.fire && blk && $('#autoG').checked) ask(blk.querySelector('p').textContent, blk);
  }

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
  $('#bClear').onclick = () => { $('#nb').innerHTML = ''; $('#tr').innerHTML = ''; $('#out').innerHTML = ''; $('#paste').value = ''; state.lastAsked.clear(); };

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
