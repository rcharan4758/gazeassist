const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), {EventEmitter}=require('node:events');
const source=fs.readFileSync(require.resolve('../public/sync.js'),'utf8');
function harness(url) {
  const peers=[], jobs=new Map(), elements=new Map(), docEvents=new EventEmitter(), winEvents=new EventEmitter(), storage=new Map();let clock=0, next=0;
  class Conn extends EventEmitter{constructor(peer){super();this.peer=peer;this.open=true;this.sent=[];}send(m){this.sent.push(m);}close(){this.open=false;this.emit('close');}}
  class Call extends EventEmitter{constructor(peer){super();this.peer=peer;this.closed=false;}answer(){this.answered=true;}close(){if(!this.closed){this.closed=true;this.emit('close');}}}
  class Peer extends EventEmitter{constructor(id,opts){super();this.id=id;this.opts=opts;this.calls=[];peers.push(this);}connect(code){return this.conn=new Conn(code);}call(code){const c=new Call(code);this.calls.push(c);return c;}destroy(){this.destroyed=true;this.conn?.close();}reconnect(){this.disconnected=false;}}
  const node=()=>({style:{},classList:{add(){},toggle(){}},append(){},remove(){},parentElement:{style:{}},getContext:()=>({clearRect(){},beginPath(){},arc(){},fill(){}}),play:()=>Promise.resolve(),pause(){},videoWidth:0});
  const document={hidden:false,head:{append(){}},createElement:node,querySelector:s=>{if(!elements.has(s))elements.set(s,node());return elements.get(s);},addEventListener:(name,fn)=>docEvents.on(name,fn)};
  const context={window:null,location:new URL(url),URL,URLSearchParams,document,Peer,crypto:require('node:crypto').webcrypto,performance:{now:()=>clock},Date:{now:()=>clock},navigator:{onLine:true},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},qrcode:()=>({addData(){},make(){},createSvgTag:()=>'<svg/>'}),innerWidth:800,innerHeight:600,addEventListener:(name,fn)=>winEvents.on(name,fn),setTimeout:(fn,ms)=>{const id=++next;jobs.set(id,{fn,at:clock+ms});return id;},clearTimeout:id=>jobs.delete(id),setInterval:(fn,ms)=>{const id=++next;jobs.set(id,{fn,at:clock+ms,ms});return id;},clearInterval:id=>jobs.delete(id),console};
  context.window=context;vm.runInNewContext(source,context);
  const advance=ms=>{const end=clock+ms;while(true){const entry=[...jobs].sort((a,b)=>a[1].at-b[1].at)[0];if(!entry||entry[1].at>end)break;clock=entry[1].at;if(entry[1].ms)entry[1].at+=entry[1].ms;else jobs.delete(entry[0]);entry[1].fn();}clock=end;};
  return {sync:context.GaSync,peers,advance,elements,Conn,Call,
    hide:()=>{document.hidden=true;docEvents.emit('visibilitychange');},
    show:()=>{document.hidden=false;docEvents.emit('visibilitychange');},
    event:(name,value={})=>winEvents.emit(name,value),
    online:value=>{context.navigator.onLine=value;winEvents.emit(value?'online':'offline');}
  };
}
(async()=>{
  const laptop=harness('https://gaze.example/');
  const statuses=[];
  let stopped=0;
  const track={stop:()=>stopped++,addEventListener(){}};
  const stream={getVideoTracks:()=>[track],getTracks:()=>[track]};
  const link=await laptop.sync.host({onStatus:s=>statuses.push(s),getLayout:()=>({vw:800,vh:600,blocks:[]})});
  assert.equal(laptop.peers[0].opts.host,'gazeassist-broker.onrender.com');
  link.startShare(stream);
  laptop.advance(25000); // Render hands off to cloud after a bounded startup attempt.
  assert.equal(laptop.peers.length,2);assert.equal(laptop.peers[0].destroyed,true);
  const cloud=laptop.peers[1];assert.equal(cloud.opts.host,undefined);assert.match(cloud.id,/^ga-p-/);
  cloud.emit('open');
  const ready=statuses.at(-1);assert.equal(ready.state,'waiting');assert.equal(new URL(ready.url).searchParams.get('pair'),cloud.id);
  const phone=harness('https://gaze.example/?pair='+cloud.id);
  phone.sync.viewer(cloud.id);assert.equal(phone.peers[0].opts.host,undefined);
  phone.peers[0].emit('open');const c=phone.peers[0].conn;
  c.emit('open');assert.equal(c.sent[0].t,'hello');
  const hostConn=new laptop.Conn('viewer-device');cloud.emit('connection',hostConn);
  hostConn.emit('data',{t:'hello',token:'phone-1'});
  await Promise.resolve();await Promise.resolve();
  assert.equal(link.viewerCount(),1);
  assert.equal(hostConn.sent.find(m=>m.t==='l').sharing,true);
  assert.equal(cloud.calls.length,1);
  c.emit('data',{t:'l',vw:800,vh:600,blocks:[],sharing:true});
  assert.match(phone.elements.get('#vstatus').textContent,/Waiting for screen video/);
  const unrelated=new phone.Call('not-the-laptop');phone.peers[0].emit('call',unrelated);assert.equal(unrelated.answered,undefined);
  const call=new phone.Call(cloud.id);phone.peers[0].emit('call',call);assert.equal(call.answered,true);
  call.emit('stream',{id:'mock-screen'});phone.elements.get('#vvideo').videoWidth=640;phone.elements.get('#vvideo').onplaying();
  assert.match(phone.elements.get('#vstatus').textContent,/showing the laptop screen/);
  // iOS quick app switch: even a sub-two-second background interval discards the old peer.
  assert.equal(phone.elements.get('#vReconnect').style.display,'');
  const oldPhonePeer=phone.peers[0];const device=c.sent[0].token;
  phone.hide();assert.equal(oldPhonePeer.destroyed,true);assert.match(phone.elements.get('#vstatus').textContent,/Paused/);
  phone.advance(60000);assert.equal(phone.peers.length,1); // no retry storm in the background
  phone.show();assert.equal(phone.peers.length,2);
  phone.event('focus');phone.event('pageshow',{persisted:true});assert.equal(phone.peers.length,2); // duplicate lifecycle events
  const newPhonePeer=phone.peers[1];newPhonePeer.emit('open');const nc=newPhonePeer.conn;nc.emit('open');
  assert.equal(nc.peer,cloud.id);assert.equal(nc.sent[0].token,device); // same session, same phone
  oldPhonePeer.emit('error',{type:'network'});assert.equal(newPhonePeer.destroyed,undefined);
  // The laptop may not know the old phone disappeared. A new authenticated connection replaces it.
  const replacement=new laptop.Conn('viewer-device-new');cloud.emit('connection',replacement);
  replacement.emit('data',{t:'hello',token:'phone-1'});await Promise.resolve();await Promise.resolve();
  assert.equal(hostConn.open,false);assert.equal(link.viewerCount(),1);assert.equal(stopped,0);assert.equal(cloud.calls.length,2);
  nc.emit('data',{t:'l',vw:800,vh:600,blocks:[],sharing:true});
  const newCall=new phone.Call(cloud.id);newPhonePeer.emit('call',newCall);newCall.emit('stream',{id:'mock-resumed-screen'});phone.elements.get('#vvideo').onplaying();
  assert.match(phone.elements.get('#vstatus').textContent,/showing the laptop screen/);
  // An open-looking zombie connection without host heartbeat must recover without any error event.
  phone.advance(16000);assert.equal(newPhonePeer.destroyed,true);assert.equal(phone.peers.length,3);
  const afterWatchdog=phone.peers[2];phone.online(false);assert.equal(afterWatchdog.destroyed,true);
  phone.advance(20000);assert.equal(phone.peers.length,3);
  phone.online(true);assert.equal(phone.peers.length,4);
  phone.hide();phone.show();assert.equal(phone.peers.length,5); // very short hide/show
  phone.event('pagehide');assert.equal(phone.peers[4].destroyed,true);
  phone.event('pageshow',{persisted:true});assert.equal(phone.peers.length,6);
  phone.elements.get('#vReconnect').onclick();assert.equal(phone.peers.length,7);
  link.close();assert.equal(stopped,1);assert.equal(cloud.destroyed,true);assert.equal(hostConn.open,false);
  const custom=harness('http://localhost:8765/?ph=127.0.0.1&pp=9000&pa=/&ps=0');
  let local;
  const customLink=await custom.sync.host({onStatus:s=>local=s,getLayout:()=>({vw:1,vh:1,blocks:[]})});
  custom.peers[0].emit('open');assert.equal(new URL(local.url).searchParams.get('ph'),'127.0.0.1');
  const paired=harness(local.url);paired.sync.viewer(local.id);assert.equal(paired.peers[0].opts.port,9000);assert.equal(paired.peers[0].opts.secure,false);
  paired.peers[0].emit('open');paired.advance(25000);assert.match(paired.elements.get('#vstatus').textContent,/handshake timed out/);
  paired.advance(3000);assert.equal(paired.peers.length,2); // stale callbacks must not duplicate the retry
  paired.peers[0].emit('error',{type:'peer-unavailable'});assert.equal(paired.peers.length,2);
  customLink.close();
  const ownPhone=harness('https://gaze.example/?pair=ga-r-example');
  ownPhone.sync.viewer('ga-r-example');assert.equal(ownPhone.peers[0].opts.host,'gazeassist-broker.onrender.com');
  ownPhone.advance(65000);assert.match(ownPhone.elements.get('#vstatus').textContent,/reach the connection service/);
  console.log('pairing lifecycle ok: broker fallback, QR routing, manual code, host approval, media negotiation, clean stop, timeout, iOS background/foreground resume, zombie heartbeat, network recovery, manual reconnect and stale callback handling');
})().catch(err=>{console.error(err);process.exitCode=1;});
