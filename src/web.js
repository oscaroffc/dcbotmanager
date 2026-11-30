const express = require('express');
const path = require('path');

function createWeb({ store, log, getStats, onBroadcast }) {
  const app = express();
  const PORT = parseInt(process.env.PORT || process.env.SERVER_PORT || '3000', 10);
  const HOST = process.env.HOST || '0.0.0.0';
  const USER = process.env.DASHBOARD_USER || '';
  const PASS = process.env.DASHBOARD_PASS || '';

  // Basic Auth (kalau USER & PASS diisi)
  app.use((req, res, next) => {
    if (!USER && !PASS) return next();
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Basic ')) {
      res.set('WWW-Authenticate', 'Basic realm="Chat Manager"');
      return res.status(401).send('Auth required');
    }
    const [u, p] = Buffer.from(auth.slice(6), 'base64').toString().split(':');
    if (u === USER && p === PASS) return next();
    res.set('WWW-Authenticate', 'Basic realm="Chat Manager"');
    return res.status(401).send('Invalid credentials');
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/stats', (req, res) => res.json(getStats()));

  app.get('/api/messages', (req, res) => {
    const { guildId, channelId, q } = req.query;
    const limit = Math.min(parseInt(req.query.limit || '200', 10), 1000);
    res.json(store.query({ guildId, channelId, q, limit }));
  });

  // SSE
  const clients = new Set();
  app.get('/api/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write('retry: 3000\n\n');
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
  });

  function broadcast(data) {
    const payload = `data: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) {
      try { c.write(payload); } catch {}
    }
  }
  onBroadcast(broadcast);

  const server = app.listen(PORT, HOST, () => {
    log(`🌐 Web manager: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
    if (!USER && !PASS) {
      log('⚠️  DASHBOARD_USER/PASS kosong — dashboard TANPA auth. Isi di .env!');
    }
  });

  return { server, broadcast };
}

module.exports = { createWeb };