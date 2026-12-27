// Preloaded into the server during tests: any attempt to use the network crashes it.
import dgram from 'node:dgram';
import dns from 'node:dns';
import net from 'node:net';

const forbid = () => {
  process.stderr.write('NETWORK_USE_DETECTED\n');
  process.exit(70);
};

net.Socket.prototype.connect = forbid;
net.Server.prototype.listen = forbid;
dgram.Socket.prototype.bind = forbid;
dgram.Socket.prototype.send = forbid;
dns.lookup = forbid;
globalThis.fetch = forbid;
