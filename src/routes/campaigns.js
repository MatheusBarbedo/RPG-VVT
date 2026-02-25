const express = require('express');
const { v4: uuid } = require('uuid');
const { all, get, run } = require('../db');
const { authMiddleware } = require('../auth');
const { requireCampaignMember, isGM } = require('../access');

const campaignsRouter = express.Router();
campaignsRouter.use(authMiddleware);

function makeJoinCode() {
  // 8 chars friendly
  return Math.random().toString(36).slice(2, 6).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}

campaignsRouter.get('/', async (req, res) => {
  try {
    const rows = await all(`
      SELECT c.id, c.name, c.join_code, c.owner_user_id, c.updated_at,
             m.role
      FROM campaigns c
      INNER JOIN campaign_members m ON m.campaign_id = c.id
      WHERE m.user_id = ?
      ORDER BY c.updated_at DESC
    `, [req.user.id]);
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar campanhas.' });
  }
});

campaignsRouter.post('/', async (req, res) => {
  try {
    const id = uuid();
    const name = String(req.body.name || 'Nova campanha').trim();
    const join_code = makeJoinCode();
    const now = new Date().toISOString();

    await run(
      'INSERT INTO campaigns (id, owner_user_id, name, join_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, req.user.id, name, join_code, now, now]
    );

    await run(
      'INSERT INTO campaign_members (campaign_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
      [id, req.user.id, 'GM', now]
    );

    res.status(201).json({ id, name, join_code, role: 'GM', updated_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar campanha.' });
  }
});

campaignsRouter.post('/join', async (req, res) => {
  try {
    const code = String(req.body.joinCode || '').trim().toUpperCase();
    if (!code || code.length < 6) return res.status(400).json({ error: 'Código inválido.' });

    const camp = await get('SELECT id, name, join_code, updated_at FROM campaigns WHERE join_code = ?', [code]);
    if (!camp) return res.status(404).json({ error: 'Campanha não encontrada.' });

    const banned = await get('SELECT 1 as x FROM campaign_bans WHERE campaign_id = ? AND user_id = ?', [camp.id, req.user.id]);
    if (banned) return res.status(403).json({ error: 'Você foi banido desta campanha.' });

    const existing = await get('SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', [camp.id, req.user.id]);
    if (existing) return res.json({ id: camp.id, name: camp.name, join_code: camp.join_code, role: existing.role, updated_at: camp.updated_at });

    const now = new Date().toISOString();
    await run('INSERT INTO campaign_members (campaign_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
      [camp.id, req.user.id, 'PLAYER', now]);

    res.json({ id: camp.id, name: camp.name, join_code: camp.join_code, role: 'PLAYER', updated_at: camp.updated_at });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao entrar na campanha.' });
  }
});

campaignsRouter.delete('/:id/leave', async (req, res) => {
  try {
    const campId = req.params.id;
    const member = await get('SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', [campId, req.user.id]);
    if (!member) return res.json({ ok: true });

    // Owner/GM não pode sair por aqui (MVP)
    const camp = await get('SELECT owner_user_id FROM campaigns WHERE id = ?', [campId]);
    if (camp && camp.owner_user_id === req.user.id) {
      return res.status(400).json({ error: 'O dono (GM) não pode sair. (MVP)' });
    }

    await run('DELETE FROM campaign_members WHERE campaign_id = ? AND user_id = ?', [campId, req.user.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao sair.' });
  }
});


campaignsRouter.delete('/:id', async (req, res) => {
  try {
    const campId = req.params.id;

    const camp = await get('SELECT id, owner_user_id FROM campaigns WHERE id = ?', [campId]);
    if (!camp) return res.json({ ok: true });

    if (camp.owner_user_id !== req.user.id) {
      return res.status(403).json({ error: 'Apenas o GM (dono) pode deletar a campanha.' });
    }

    // Remove cenas da campanha, membros e campanha (ordem importa)
    await run('DELETE FROM scenes WHERE campaign_id = ?', [campId]);
    await run('DELETE FROM campaign_members WHERE campaign_id = ?', [campId]);
    await run('DELETE FROM campaigns WHERE id = ?', [campId]);

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao deletar campanha.' });
  }
});

/** Members list */
campaignsRouter.get('/:id/members', async (req, res) => {
  try {
    const campId = req.params.id;
    const member = await requireCampaignMember(campId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });

    const rows = await all(`
      SELECT u.id as user_id, u.username, m.role, m.created_at
      FROM campaign_members m
      INNER JOIN users u ON u.id = m.user_id
      WHERE m.campaign_id = ?
      ORDER BY m.role DESC, u.username ASC
    `, [campId]);

    const bans = await all(`
      SELECT u.id as user_id, u.username, b.created_at
      FROM campaign_bans b
      INNER JOIN users u ON u.id = b.user_id
      WHERE b.campaign_id = ?
      ORDER BY b.created_at DESC
    `, [campId]);

    res.json({ members: rows, bans });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar membros.' });
  }
});

/** GM removes member */
campaignsRouter.delete('/:id/members/:userId', async (req, res) => {
  try {
    const campId = req.params.id;
    const targetUserId = req.params.userId;

    const camp = await get('SELECT owner_user_id FROM campaigns WHERE id = ?', [campId]);
    if (!camp) return res.json({ ok: true });
    if (camp.owner_user_id !== req.user.id) return res.status(403).json({ error: 'Apenas GM pode remover.' });
    if (targetUserId === req.user.id) return res.status(400).json({ error: 'GM não pode se remover.' });

    await run('DELETE FROM campaign_members WHERE campaign_id = ? AND user_id = ?', [campId, targetUserId]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao remover membro.' });
  }
});

/** GM bans member (remove + add ban) */
campaignsRouter.post('/:id/ban/:userId', async (req, res) => {
  try {
    const campId = req.params.id;
    const targetUserId = req.params.userId;

    const camp = await get('SELECT owner_user_id FROM campaigns WHERE id = ?', [campId]);
    if (!camp) return res.json({ ok: true });
    if (camp.owner_user_id !== req.user.id) return res.status(403).json({ error: 'Apenas GM pode banir.' });
    if (targetUserId === req.user.id) return res.status(400).json({ error: 'GM não pode se banir.' });

    const now = new Date().toISOString();
    await run('DELETE FROM campaign_members WHERE campaign_id = ? AND user_id = ?', [campId, targetUserId]);
    await run('INSERT OR REPLACE INTO campaign_bans (campaign_id, user_id, created_at) VALUES (?, ?, ?)', [campId, targetUserId, now]);

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao banir.' });
  }
});

/** GM unbans */
campaignsRouter.delete('/:id/ban/:userId', async (req, res) => {
  try {
    const campId = req.params.id;
    const targetUserId = req.params.userId;

    const camp = await get('SELECT owner_user_id FROM campaigns WHERE id = ?', [campId]);
    if (!camp) return res.json({ ok: true });
    if (camp.owner_user_id !== req.user.id) return res.status(403).json({ error: 'Apenas GM pode desbanir.' });

    await run('DELETE FROM campaign_bans WHERE campaign_id = ? AND user_id = ?', [campId, targetUserId]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao desbanir.' });
  }
});

/** Export campaign (GM) */
campaignsRouter.get('/:id/export', async (req, res) => {
  try {
    const campId = req.params.id;
    const camp = await get('SELECT id, name, join_code, owner_user_id, created_at, updated_at FROM campaigns WHERE id = ?', [campId]);
    if (!camp) return res.status(404).json({ error: 'Campanha não encontrada.' });
    if (camp.owner_user_id !== req.user.id) return res.status(403).json({ error: 'Apenas GM pode exportar.' });

    const members = await all(`
      SELECT u.username, m.role, m.created_at
      FROM campaign_members m INNER JOIN users u ON u.id = m.user_id
      WHERE m.campaign_id = ?
    `, [campId]);

    const handoutFolders = await all('SELECT * FROM handout_folders WHERE campaign_id = ?', [campId]);
    const handouts = await all('SELECT * FROM handouts WHERE campaign_id = ?', [campId]);
    const scenes = await all('SELECT id, name, data_json, created_at, updated_at FROM scenes WHERE campaign_id = ?', [campId]);
    const assets = await all('SELECT * FROM assets WHERE campaign_id = ?', [campId]);

    res.json({
      version: 1,
      exported_at: new Date().toISOString(),
      campaign: camp,
      members,
      handoutFolders,
      handouts,
      scenes: scenes.map(s => ({ ...s, data: JSON.parse(s.data_json) })),
      assets
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao exportar.' });
  }
});

/** Import campaign (creates new campaign for current user as GM) */
campaignsRouter.post('/import', async (req, res) => {
  try {
    const payload = req.body;
    if (!payload?.campaign?.name) return res.status(400).json({ error: 'Payload inválido.' });

    const newId = require('uuid').v4();
    const name = String(payload.campaign.name || 'Campanha importada').trim();
    const join_code = (Math.random().toString(36).slice(2, 6).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase());
    const now = new Date().toISOString();

    await run('INSERT INTO campaigns (id, owner_user_id, name, join_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [newId, req.user.id, name, join_code, now, now]);

    await run('INSERT INTO campaign_members (campaign_id, user_id, role, created_at) VALUES (?, ?, ?, ?)',
      [newId, req.user.id, 'GM', now]);

    // handouts
    const folderMap = new Map(); // old->new
    for (const f of (payload.handoutFolders || [])) {
      const nid = require('uuid').v4();
      folderMap.set(f.id, nid);
      await run('INSERT INTO handout_folders (id, campaign_id, parent_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [nid, newId, f.parent_id ? folderMap.get(f.parent_id) || null : null, f.name || 'Pasta', now, now]);
    }

    for (const h of (payload.handouts || [])) {
      const hid = require('uuid').v4();
      await run('INSERT INTO handouts (id, campaign_id, folder_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [hid, newId, h.folder_id ? folderMap.get(h.folder_id) || null : null, h.title || 'Handout', h.content || '', now, now]);
    }

    // scenes
    for (const s of (payload.scenes || [])) {
      const sid = require('uuid').v4();
      const data = s.data || (s.data_json ? JSON.parse(s.data_json) : {});
      await run('INSERT INTO scenes (id, user_id, campaign_id, name, data_json, created_at, updated_at) VALUES (?, NULL, ?, ?, ?, ?, ?)',
        [sid, newId, s.name || 'Cenário', JSON.stringify(data), now, now]);
    }

    res.json({ id: newId, name, join_code, role: 'GM', updated_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao importar.' });
  }
});


// Cenário ativo (mesa)
campaignsRouter.get('/:id/active-scene', async (req, res) => {
  try {
    const campId = req.params.id;
    const member = await requireCampaignMember(campId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });

    const camp = await get('SELECT active_scene_id FROM campaigns WHERE id = ?', [campId]);
    res.json({ active_scene_id: camp?.active_scene_id || null, role: member.role });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao carregar cenário ativo.' });
  }
});

campaignsRouter.put('/:id/active-scene', async (req, res) => {
  try {
    const campId = req.params.id;
    const member = await requireCampaignMember(campId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });
    if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode alterar o cenário ativo.' });

    const sceneId = req.body.sceneId ? String(req.body.sceneId) : null;

    if (sceneId) {
      const sc = await get('SELECT id FROM scenes WHERE id = ? AND campaign_id = ?', [sceneId, campId]);
      if (!sc) return res.status(400).json({ error: 'Cenário inválido para essa campanha.' });
    }

    const now = new Date().toISOString();
    await run('UPDATE campaigns SET active_scene_id = ?, updated_at = ? WHERE id = ?', [sceneId, now, campId]);
    res.json({ ok: true, active_scene_id: sceneId });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao definir cenário ativo.' });
  }
});

module.exports = { campaignsRouter };


