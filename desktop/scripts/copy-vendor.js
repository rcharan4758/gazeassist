// Copies the shared pairing code and libraries from ../public so the desktop app is self-contained.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '../../public'), dst = path.join(__dirname, '../vendor');
fs.mkdirSync(dst, { recursive: true });
for (const f of ['sync.js', 'vendor/peerjs.min.js', 'vendor/qrcode.js']) fs.copyFileSync(path.join(src, f), path.join(dst, path.basename(f)));
console.log('vendor files copied');
