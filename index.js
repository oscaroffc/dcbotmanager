require('dotenv').config();
const { MessageStore } = require('./src/store');
const { createBot } = require('./src/bot');
const { createWeb } = require('./src/web');

const TOKEN = process.env.DISCORD_TOKEN;
if (!TOKEN) {
  console.error('❌ DISCORD_TOKEN belum diset di .env');
  process.exit(1);
}

const allowedGuildIds = (process.env.ALLOWED_GUILD_IDS || '')
  .split(',').map(s => s.trim()).filter(Boolean);

const store = new MessageStore({
  max: parseInt(process.env.MAX_MESSAGES || '5000', 10),
});

const c = {
  r: '\x1b[0m', d: '\x1b[2m', g: '\x1b[90m',
  cy: '\x1b[36m', gr: '\x1b[32m', ye: '\x1b[33m',
  re: '\x1b[31m', bl: '\x1b[34m', mg: '\x1b[35m', b: '\x1b[1m',
};

function ts() {
  return new Date().toLocaleTimeString('id-ID', { hour12: false });
}

function log(msg) {
  console.log(`${c.d}[${ts()}]${c.r} ${msg}`);
}

function logMessage(m) {
  const time = new Date(m.createdAt).toLocaleTimeString('id-ID', { hour12: false });
  const color = m.author.bot ? c.mg : c.cy;
  const tag = m.author.bot ? `${c.mg}[BOT]${c.r}` : '';
  const content = m.content || (m.attachments?.length ? `${c.d}<lampiran>${c.r}` : '');
  console.log(
    `${c.d}[${time}]${c.r} ${c.bl}[${m.guildName}]${c.r} ` +
    `${c.gr}#${m.channelName}${c.r} ${color}@${m.author.displayName}${c.r}: ` +
    `${tag}${content}`
  );
}

// Wiring: web dibuat dulu supaya punya fungsi broadcast
let broadcaster = () => {};
const web = createWeb({
  store,
  log,
  getStats: () => buildStats(),
  onBroadcast: (fn) => { broadcaster = fn; },
});

// Stats dari cache discord (diisi bot saat ready)
let botClient = null;
function buildStats() {
  const guilds = [];
  if (botClient) {
    for (const g of botClient.guilds.cache.values()) {
      if (allowedGuildIds.length && !allowedGuildIds.includes(g.id)) continue;
      const channels = [];
      for (const ch of g.channels.cache.values()) {
        if (!ch.isTextBased?.()) continue;
        const count = store.query({ guildId: g.id, channelId: ch.id, limit: 100000 }).length;
        channels.push({ id: ch.id, name: ch.name, count });
      }
      channels.sort((a, b) => a.name.localeCompare(b.name));
      guilds.push({ id: g.id, name: g.name, channels });
    }
  }
  return { guilds, total: store.size() };
}

botClient = createBot({
  token: TOKEN,
  allowedGuildIds,
  store,
  log,
  backfillLimit: parseInt(process.env.BACKFILL_LIMIT || '0', 10),
  onNew: (entry) => {
    logMessage(entry);
    broadcaster(entry);
  },
  onEdit: (patch) => broadcaster({ ...patch, type: 'edit' }),
  onDelete: (patch) => broadcaster({ ...patch, type: 'delete' }),
});

process.on('SIGTERM', () => {
  log('Menerima SIGTERM, menutup…');
  botClient.destroy().catch(() => {});
  web.server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000);
});

log('running');
