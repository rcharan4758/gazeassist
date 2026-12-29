// Self-hosted PeerJS signaling broker for GazeAssist.
//
// Why this exists: PeerJS's default free public broker (0.peerjs.com) is a shared
// community resource with no uptime guarantee. It can be fast one day and flaky or
// overloaded the next -- which looks exactly like "it worked yesterday, not today"
// even though nothing in the app changed. Running our own tiny broker removes that
// variable entirely: it's always the same server, under our control.
//
// This process ONLY handles signaling (two devices finding each other and agreeing
// to connect). The actual screen-share video/audio never passes through this server --
// that's still a direct (or TURN-relayed) WebRTC connection between the two devices.
const { PeerServer } = require('peer');

const port = process.env.PORT || 9000;

const server = PeerServer({
  port,
  host: '0.0.0.0', // bind explicitly -- some hosts/sandboxes don't support the default dual-stack '::' bind
  path: '/',
  allow_discovery: false,
  proxied: true, // we're always behind a host's reverse proxy (Render, Fly, Railway, etc.)
});

server.on('connection', (client) => {
  console.log(`[broker] peer connected: ${client.getId()}`);
});

server.on('disconnect', (client) => {
  console.log(`[broker] peer disconnected: ${client.getId()}`);
});

console.log(`[broker] GazeAssist signaling broker listening on port ${port}`);
