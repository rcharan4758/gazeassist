const { PeerServer } = require('peer'); PeerServer({ port: 9000, host: '127.0.0.1', path: '/', allow_discovery: false }); console.log('peer up');
