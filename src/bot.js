const { Client, GatewayIntentBits, Events } = require('discord.js');

function toEntry(msg) {
  return {
    id: msg.id,
    guildId: msg.guild.id,
    guildName: msg.guild.name,
    channelId: msg.channel.id,
    channelName: msg.channel.name || 'dm',
    author: {
      id: msg.author.id,
      username: msg.author.username,
      displayName: msg.member?.displayName || msg.author.username,
      avatar: msg.author.displayAvatarURL({ size: 64, extension: 'png' }),
      bot: msg.author.bot,
    },
    content: msg.content,
    attachments: msg.attachments.map(a => ({
      url: a.url, name: a.name, contentType: a.contentType, size: a.size,
    })),
    embeds: msg.embeds.map(e => ({ title: e.title || null, description: e.description || null })),
    createdAt: msg.createdAt.toISOString(),
    editedAt: null,
    deleted: false,
  };
}

function createBot({ token, allowedGuildIds, store, log, backfillLimit, onNew, onEdit, onDelete }) {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  client.once(Events.ClientReady, async () => {
    log(`✅ Login sebagai \x1b[1m${client.user.tag}\x1b[0m`);
    log(`📡 Bot berada di ${client.guilds.cache.size} server:`);
    for (const g of client.guilds.cache.values()) {
      const ok = !allowedGuildIds.length || allowedGuildIds.includes(g.id);
      log(`   - ${g.name} (${g.id}) ${ok ? '' : '⚠️ tidak di-whitelist (diabaikan)'}`);
    }

    if (backfillLimit > 0) {
      log(`📥 Backfill ${backfillLimit} pesan terakhir per channel…`);
      for (const guild of client.guilds.cache.values()) {
        if (allowedGuildIds.length && !allowedGuildIds.includes(guild.id)) continue;
        try {
          const channels = await guild.channels.fetch();
          for (const ch of channels.values()) {
            if (!ch?.isTextBased?.() || ch.isThread?.()) continue;
            try {
              const msgs = await ch.messages.fetch({ limit: Math.min(backfillLimit, 100) });
              let added = 0;
              for (const m of [...msgs.values()].reverse()) {
                if (m.author.bot) continue;
                if (store.has(m.id)) continue;
                store.add(toEntry(m));
                added++;
              }
              log(`     #${ch.name}: ${added} pesan`);
            } catch { /* no access */ }
          }
        } catch (e) {
          log(`⚠️ Gagal backfill ${guild.name}: ${e.message}`);
        }
      }
    }
    log('🚀 Bot siap menerima pesan.');
  });

  client.on(Events.MessageCreate, (msg) => {
    if (!msg.guild) return;
    if (allowedGuildIds.length && !allowedGuildIds.includes(msg.guild.id)) return;
    if (msg.author.id === client.user.id) return;
    const entry = toEntry(msg);
    store.add(entry);
    onNew(entry);
  });

  client.on(Events.MessageUpdate, (_old, newMsg) => {
    const gid = newMsg.guildId || newMsg.guild?.id;
    if (!gid) return;
    if (allowedGuildIds.length && !allowedGuildIds.includes(gid)) return;
    const patch = { content: newMsg.content, editedAt: new Date().toISOString() };
    store.update(newMsg.id, patch);
    onEdit({ id: newMsg.id, guildId: gid, channelId: newMsg.channelId, ...patch });
  });

  client.on(Events.MessageDelete, (msg) => {
    const gid = msg.guildId;
    if (!gid) return;
    if (allowedGuildIds.length && !allowedGuildIds.includes(gid)) return;
    store.remove(msg.id);
    onDelete({ id: msg.id, guildId: gid, channelId: msg.channelId });
  });

  client.login(token).catch(err => {
    log(`❌ Gagal login Discord: ${err.message}`);
    process.exit(1);
  });

  return client;
}

module.exports = { createBot };