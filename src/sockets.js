const presenceByCampaign = new Map(); // campaignId -> Map(userId -> {userId, username, joinedAt})
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { get, run } = require('./db');
const { getSceneAccess, isGM } = require('./access');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'troque-este-segredo';
}

function setupSockets(server) {
  const io = new Server(server, { cors: { origin: '*' } });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Não autenticado.'));
      const decoded = jwt.verify(token, getJwtSecret());
      socket.user = decoded;
      next();
    } catch {
      next(new Error('Token inválido.'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('campaign:setActiveScene', async ({ campaignId, sceneId }) => {
  try {
    if (!campaignId) return;
    const { requireCampaignMember, isGM } = require('./access');
    const member = await requireCampaignMember(campaignId, socket.user.id);
    if (!member) return;
    if (!isGM(member.role)) return;

    if (sceneId) {
      const sc = await get('SELECT id FROM scenes WHERE id = ? AND campaign_id = ?', [sceneId, campaignId]);
      if (!sc) return;
    }

    const now = new Date().toISOString();
    await run('UPDATE campaigns SET active_scene_id = ?, updated_at = ? WHERE id = ?', [sceneId || null, now, campaignId]);

    io.to('camp:' + campaignId).emit('campaign:activeSceneChanged', { campaignId, sceneId: sceneId || null });
  } catch(e){ console.error(e); }
});

socket.on('campaign:join', async ({ campaignId }) => {
  try {
    if (!campaignId) return;
    const { requireCampaignMember } = require('./access');
    const member = await requireCampaignMember(campaignId, socket.user.id);
    if (!member) return;

    const room = 'camp:' + campaignId;
    socket.join(room);
    socket._campaignRooms = socket._campaignRooms || new Set();
    socket._campaignRooms.add(campaignId);

    if (!presenceByCampaign.has(campaignId)) presenceByCampaign.set(campaignId, new Map());
    presenceByCampaign.get(campaignId).set(socket.user.id, {
      userId: socket.user.id,
      username: socket.user.username,
      joinedAt: new Date().toISOString()
    });

    io.to(room).emit('campaign:presence', {
      campaignId,
      online: Array.from(presenceByCampaign.get(campaignId).values())
    });
  } catch(e){ console.error(e); }
});


    socket.on('chat:send', async ({ campaignId, message }) => {
      try {
        if (!campaignId || !message) return;
        const member = await require('./access').requireCampaignMember(campaignId, socket.user.id);
        if (!member) return;
        const { v4: uuid } = require('uuid');
        const id = uuid();
        const now = new Date().toISOString();
        const msg = String(message).slice(0, 2000);
        await run('INSERT INTO chat_messages (id, campaign_id, user_id, username, message, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [id, campaignId, socket.user.id, socket.user.username, msg, now]);
        const payload = { id, campaign_id: campaignId, user_id: socket.user.id, username: socket.user.username, message: msg, created_at: now };
        io.to('camp:' + campaignId).emit('chat:message', payload);
      } catch(e){ console.error(e); }
    });

    socket.on('scene:join', async ({ sceneId }) => {
      try {
        if (!sceneId) return;
        const access = await getSceneAccess(sceneId, socket.user.id);
        if (!access) return;
        socket.join(sceneId);
        socket.emit('scene:joined', { sceneId });
      } catch (e) {
        console.error(e);
      }
    });

    socket.on('scene:tokenMoved', async ({ sceneId, tokenId, x, y }) => {
      try {
        if (!sceneId || !tokenId) return;
        const access = await getSceneAccess(sceneId, socket.user.id);
        if (!access) return;

        const row = await get('SELECT data_json FROM scenes WHERE id = ?', [sceneId]);
        if (!row) return;

        const data = JSON.parse(row.data_json || '{}');
        data.tokens = Array.isArray(data.tokens) ? data.tokens : [];
        const t = data.tokens.find(z => z.id === tokenId);
        // permission: players move only own tokens; GM can move any
        if (t && access.mode === 'campaign' && !isGM(access.role)) {
          if (t.owner_user_id && t.owner_user_id !== socket.user.id) return;
        }
        if (t) {
          t.x = x; t.y = y;
          const now = new Date().toISOString();
          await run('UPDATE scenes SET data_json = ?, updated_at = ? WHERE id = ?',
            [JSON.stringify(data), now, sceneId]);

          socket.to(sceneId).emit('scene:tokenMoved', { tokenId, x, y });
        }
      } catch (e) {
        console.error(e);
      }
    });

    socket.on('scene:ping', async ({ sceneId, x, y }) => {
      try {
        if (!sceneId) return;
        const access = await getSceneAccess(sceneId, socket.user.id);
        if (!access) return;
        socket.to(sceneId).emit('scene:ping', { x, y });
      } catch(e){ console.error(e); }
    });

    
socket.on('scene:setTokenOwner', async ({ sceneId, tokenId }) => {
  try {
    if (!sceneId || !tokenId) return;
    const access = await getSceneAccess(sceneId, socket.user.id);
    if (!access) return;

    const row = await get('SELECT data_json FROM scenes WHERE id = ?', [sceneId]);
    if (!row) return;

    const data = JSON.parse(row.data_json || '{}');
    data.tokens = Array.isArray(data.tokens) ? data.tokens : [];
    const t = data.tokens.find(z => z.id === tokenId);
    if (!t) return;

    // campanha:
    // - GM pode setar qualquer token
    // - Player só pode setar owner para si se token estiver sem owner ou já for dele
    if (access.mode === 'campaign' && !isGM(access.role)) {
      if (t.owner_user_id && t.owner_user_id !== socket.user.id) return;
      t.owner_user_id = socket.user.id;
    } else {
      t.owner_user_id = socket.user.id;
    }

    const now = new Date().toISOString();
    await run('UPDATE scenes SET data_json = ?, updated_at = ? WHERE id = ?', [JSON.stringify(data), now, sceneId]);

    io.to(sceneId).emit('scene:refresh', { data });
  } catch(e){ console.error(e); }
});

    socket.on('scene:save', async ({ sceneId, data }) => {
      try {
        if (!sceneId) return;
        const access = await getSceneAccess(sceneId, socket.user.id);
        if (!access) return;

        if (access.mode === 'campaign' && !isGM(access.role)) return;

        const now = new Date().toISOString();
        await run('UPDATE scenes SET data_json = ?, updated_at = ? WHERE id = ?',
          [JSON.stringify(data || {}), now, sceneId]);

        socket.to(sceneId).emit('scene:refresh', { data });
      } catch (e) {
        console.error(e);
      }
    });
  socket.on('disconnect', () => {
    try {
      const rooms = socket._campaignRooms ? Array.from(socket._campaignRooms) : [];
      for (const campaignId of rooms) {
        const map = presenceByCampaign.get(campaignId);
        if (!map) continue;
        map.delete(socket.user.id);

        io.to('camp:' + campaignId).emit('campaign:presence', {
          campaignId,
          online: Array.from(map.values())
        });

        if (map.size === 0) presenceByCampaign.delete(campaignId);
      }
    } catch(e){ console.error(e); }
  });
});

console.log('[Sockets] Socket.IO ok');
}

module.exports = { setupSockets };
