class MessageStore {
  constructor({ max = 5000 } = {}) {
    this.max = max;
    this.buffer = [];
    this.byId = new Map();
  }

  size() { return this.buffer.length; }
  has(id) { return this.byId.has(id); }

  add(msg) {
    if (this.byId.has(msg.id)) return;
    this.buffer.push(msg);
    this.byId.set(msg.id, msg);
    while (this.buffer.length > this.max) {
      const old = this.buffer.shift();
      this.byId.delete(old.id);
    }
  }

  update(id, patch) {
    const m = this.byId.get(id);
    if (m) Object.assign(m, patch);
  }

  remove(id) {
    const m = this.byId.get(id);
    if (m) m.deleted = true;
  }

  query({ guildId, channelId, q, limit = 200 } = {}) {
    let list = this.buffer;
    if (guildId) list = list.filter(m => m.guildId === guildId);
    if (channelId) list = list.filter(m => m.channelId === channelId);
    if (q) {
      const s = q.toLowerCase();
      list = list.filter(m =>
        (m.content || '').toLowerCase().includes(s) ||
        (m.author?.displayName || '').toLowerCase().includes(s) ||
        (m.author?.username || '').toLowerCase().includes(s)
      );
    }
    return list.slice(-limit);
  }
}

module.exports = { MessageStore };