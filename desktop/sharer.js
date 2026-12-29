(() => {
  const $ = s => document.querySelector(s);
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} }, del: k => { try { localStorage.removeItem(k); } catch (_) {} } };
  const desktop = window.desktop || { setSharing() {}, requestStop() {}, onStop() {}, screenSource: async () => { throw new Error('Run this inside the desktop app'); } };
  let link = null, capturing = false, captureGeneration = 0;

  const approved = () => { try { return new Set(JSON.parse(LS.get('ga-approved') || '[]')); } catch (_) { return new Set(); } };
  const saveApproved = set => { LS.set('ga-approved', JSON.stringify([...set])); $('#nap').textContent = set.size; };
  const setStatus = (t, cls) => { const e = $('#status'); e.textContent = t; e.className = 'st ' + (cls || ''); };

  // Ask the user once per new phone; phones already approved reconnect silently.
  function approve(token) {
    const set = approved();
    if (token && set.has(token)) return Promise.resolve(true);
    $('#ask').style.display = 'block';
    return new Promise(res => {
      const done = ok => { $('#ask').style.display = 'none'; if (ok && token) { set.add(token); saveApproved(set); } res(ok); };
      $('#allow').onclick = () => done(true); $('#deny').onclick = () => done(false);
    });
  }

  async function capture() {
    // The main process gives this window the primary screen's id, so no picker and no click are needed.
    if(capturing || !link || link.sharing())return;
    capturing=true;const generation=captureGeneration;
    try {
    const id = await desktop.screenSource();
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxFrameRate: 15 } } });
    if(generation!==captureGeneration || !link || !link.connected()){st.getTracks().forEach(t=>t.stop());return;}
    link.startShare(st); desktop.setSharing(true); $('#stop').disabled = false;
    st.getVideoTracks()[0].addEventListener('ended', () => endShare());
    } finally { capturing=false; }
  }
  function endShare() { captureGeneration++; if (link && link.sharing()) link.stopShare(); desktop.setSharing(false); $('#stop').disabled = true; }

  function onStatus(st) {
    if (st.svg) $('#qr').innerHTML = st.svg;
    if (st.url) $('#url').textContent = st.url;
    if (st.state === 'connected') { setStatus('Phone connected: sharing your screen', 'live'); capture().catch(e => setStatus('Could not capture the screen: ' + e.message, '')); }
    else if (st.state === 'waiting') { endShare(); setStatus('Ready. Scan the code with your phone.', 'ok'); }
    else if (st.state === 'starting') setStatus(st.message || 'Starting…');
    else if (st.state === 'error') setStatus('Problem: ' + st.message);
  }

  async function start() {
    $('#setup').style.display = 'none'; $('#main').style.display = 'block';
    let id = LS.get('ga-id'); if (!id) { id = GaSync.newCode(); LS.set('ga-id', id); }
    saveApproved(approved());
    link = await GaSync.host({ id, onStatus, approve, viewerUrl: LS.get('ga-viewer'), getLayout: () => ({ vw: 16, vh: 9, blocks: [] }) });
  }

  $('#save').onclick = () => {
    let v = $('#viewer').value.trim(); if (!/^https?:\/\//i.test(v)) { alert('Enter a full address starting with https://'); return; }
    LS.set('ga-viewer', v.replace(/[?#].*$/, '')); start();
  };
  $('#stop').onclick = () => { if (link) link.disconnectPhone(); endShare(); };
  $('#reset').onclick = () => { if (link) link.close(); LS.del('ga-id'); LS.del('ga-viewer'); endShare(); $('#main').style.display = 'none'; $('#setup').style.display = 'block'; };
  $('#forget').onclick = () => { saveApproved(new Set()); if (link) link.disconnectPhone(); };
  desktop.onStop(() => { if (link) link.disconnectPhone(); endShare(); });

  if (LS.get('ga-viewer')) start(); else $('#setup').style.display = 'block';
})();
