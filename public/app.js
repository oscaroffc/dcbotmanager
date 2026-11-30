const state = {
  guildId: null,
  channelId: null,
  q: '',
  messages: [],
  stats: { guilds: [], total: 0 },
};

const $ = (s) => document.querySelector(s);
const escapeHtml = (s) => (s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function setStatus(cls, text) {
  const el = $('#status');
  el.className = 'status ' + cls;
  el.textContent = text;
}

async function loadStats() {
  try {
    const r = await fetch('/api/stats');
    state.stats = await r.json();
    renderTree();
  } catch {}
}

function renderTree() {
  const tree = $('#tree');
  tree.innerHTML = '';

  const all = document.createElement('div');
  all.className = 'channel' + (!state.channelId ? ' active' : '');
  all.textContent = '🔎 Semua channel';
  all.onclick = () => { state.guildId = null; state.channelId = null; loadMessages(); renderTree(); };
  tree.appendChild(all);

  for (const g of state.stats.guilds) {
    const block = document.createElement('div');
    block.className = 'guild';
    const h = document.createElement('h3');
    h.textContent = '🏰 ' + g.name;
    block.appendChild(h);
    for (const ch of g.channels) {
      const el = document.createElement('div');
      el.className = 'channel' + (state.channelId === ch.id ? ' active' : '');
      el.innerHTML = `<span>#${escapeHtml(ch.name)}</span><span class="count">${ch.count}</span>`;
      el.onclick = () => {
        state.guildId = g.id; state.channelId = ch.id;
        loadMessages(); renderTree();
      };
      block.appendChild(el);
    }
    tree.appendChild(block);
  }
}

async function loadMessages() {
  const p = new URLSearchParams();
  if (state.guildId) p.set('guildId', state.guildId);
  if (state.channelId) p.set('channelId', state.channelId);
  if (state.q) p.set('q', state.q);
  p.set('limit', '300');
  try {
    const r = await fetch('/api/messages?' + p.toString());
    state.messages = await r.json();
    renderMessages();
    scrollBottom();
  } catch {}
}

function renderMessages() {
  const box = $('#messages');
  box.innerHTML = '';
  for (const m of state.messages) box.appendChild(renderMessage(m));
}

function renderMessage(m) {
  const el = document.createElement('div');
  el.className = 'msg' + (m.deleted ? ' deleted' : '') + (m.author?.bot ? ' bot' : '');
  el.dataset.id = m.id;
  const time = new Date(m.createdAt).toLocaleTimeString('id-ID', { hour12: false });
  const flags = (m.editedAt ? ' (diedit)' : '') + (m.deleted ? ' (dihapus)' : '');
  el.innerHTML = `
    <img class="avatar" src="${escapeHtml(m.author?.avatar || '')}" alt="">
    <div class="body">
      <div class="meta">
        <b>${escapeHtml(m.author?.displayName || '?')}</b>
        <span class="dim">#${escapeHtml(m.channelName)} · ${time}${flags}</span>
      </div>
      <div class="content">${escapeHtml(m.content || (m.attachments?.length ? '<lampiran>' : ''))}</div>
      ${(m.attachments || []).map(a =>
        `<a class="att" href="${escapeHtml(a.url)}" target="_blank" rel="noopener">📎 ${escapeHtml(a.name || 'file')}</a>`
      ).join('')}
    </div>`;
  return el;
}

function scrollBottom() {
  const box = $('#messages');
  box.scrollTop = box.scrollHeight;
}

function handleEvent(data) {
  if (data.type === 'edit') {
    const i = state.messages.findIndex(m => m.id === data.id);
    if (i >= 0) {
      state.messages[i].content = data.content;
      state.messages[i].editedAt = data.editedAt;
      renderMessages();
    }
    return;
  }
  if (data.type === 'delete') {
    const i = state.messages.findIndex(m => m.id === data.id);
    if (i >= 0) { state.messages[i].deleted = true; renderMessages(); }
    return;
  }
  // new
  if (state.guildId && data.guildId !== state.guildId) return;
  if (state.channelId && data.channelId !== state.channelId) return;
  if (state.q) {
    const s = state.q.toLowerCase();
    const hit = (data.content || '').toLowerCase().includes(s) ||
                (data.author?.displayName || '').toLowerCase().includes(s);
    if (!hit) return;
  }
  state.messages.push(data);
  if (state.messages.length > 500) state.messages.shift();
  const box = $('#messages');
  box.appendChild(renderMessage(data));
  scrollBottom();
  loadStats();
}

function connect() {
  const es = new EventSource('/api/events');
  es.onopen = () => setStatus('online', '🟢 Live');
  es.onerror = () => setStatus('offline', '🔴 Reconnect…');
  es.onmessage = (ev) => {
    try { handleEvent(JSON.parse(ev.data)); } catch {}
  };
}

$('#search').addEventListener('input', (e) => {
  state.q = e.target.value.trim();
  clearTimeout(window.__st);
  window.__st = setTimeout(loadMessages, 250);
});

(async () => {
  await loadStats();
  await loadMessages();
  connect();
  setInterval(loadStats, 30000);
})();