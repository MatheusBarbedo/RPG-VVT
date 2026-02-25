const express = require('express');
const { v4: uuid } = require('uuid');
const { all, get, run } = require('../db');
const { authMiddleware } = require('../auth');
const { requireCampaignMember, isGM } = require('../access');

const scenesRouter = express.Router();
scenesRouter.use(authMiddleware);

// GET /api/scenes?campaignId=...
scenesRouter.get('/', async (req, res) => {
  try {
    const campaignId = req.query.campaignId ? String(req.query.campaignId) : null;

    if (campaignId) {
      const member = await requireCampaignMember(campaignId, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso à campanha.' });
      if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode criar cenário na campanha.' });

      const rows = await all(
        'SELECT id, name, created_at, updated_at FROM scenes WHERE campaign_id = ? ORDER BY updated_at DESC',
        [campaignId]
      );
      return res.json(rows);
    }

    const rows = await all(
      'SELECT id, name, created_at, updated_at FROM scenes WHERE user_id = ? ORDER BY updated_at DESC',
      [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar cenários.' });
  }
});

scenesRouter.get('/:id', async (req, res) => {
  try {
    const row = await get(
      'SELECT id, name, data_json, created_at, updated_at, user_id, campaign_id FROM scenes WHERE id = ?',
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: 'Cenário não encontrado.' });

    // acesso
    if (row.user_id) {
      if (row.user_id !== req.user.id) return res.status(403).json({ error: 'Sem acesso.' });
    } else if (row.campaign_id) {
      const member = await requireCampaignMember(row.campaign_id, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso à campanha.' });
    } else {
      return res.status(403).json({ error: 'Sem acesso.' });
    }

    res.json({ ...row, data: JSON.parse(row.data_json), access_role: row.campaign_id ? (await requireCampaignMember(row.campaign_id, req.user.id)).role : null });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao obter cenário.' });
  }
});

// POST /api/scenes  { name, data, campaignId? }
scenesRouter.post('/', async (req, res) => {
  try {
    const id = uuid();
    const name = String(req.body.name || 'Novo cenário').trim();
    const data = req.body.data || { map: null, tokens: [] };
    const campaignId = req.body.campaignId ? String(req.body.campaignId) : null;
    const now = new Date().toISOString();

    if (campaignId) {
      const member = await requireCampaignMember(campaignId, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso à campanha.' });
      if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode criar cenário na campanha.' });

      await run(
        'INSERT INTO scenes (id, user_id, campaign_id, name, data_json, created_at, updated_at) VALUES (?, NULL, ?, ?, ?, ?, ?)',
        [id, campaignId, name, JSON.stringify(data), now, now]
      );

      return res.status(201).json({ id, name, created_at: now, updated_at: now });
    }

    await run(
      'INSERT INTO scenes (id, user_id, campaign_id, name, data_json, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?)',
      [id, req.user.id, name, JSON.stringify(data), now, now]
    );

    res.status(201).json({ id, name, created_at: now, updated_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar cenário.' });
  }
});

scenesRouter.put('/:id', async (req, res) => {
  try {
    const existing = await get('SELECT id, user_id, campaign_id FROM scenes WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Cenário não encontrado.' });

    if (existing.user_id) {
      if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'Sem acesso.' });
    } else if (existing.campaign_id) {
      const member = await requireCampaignMember(existing.campaign_id, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso à campanha.' });
      if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode salvar o cenário.' });
    } else {
      return res.status(403).json({ error: 'Sem acesso.' });
    }

    const name = String(req.body.name || 'Cenário').trim();
    const data = req.body.data || { map: null, tokens: [] };
    const now = new Date().toISOString();

    await run('UPDATE scenes SET name = ?, data_json = ?, updated_at = ? WHERE id = ?',
      [name, JSON.stringify(data), now, req.params.id]);

    res.json({ id: req.params.id, name, updated_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao salvar cenário.' });
  }
});

scenesRouter.delete('/:id', async (req, res) => {
  try {
    const existing = await get('SELECT id, user_id, campaign_id FROM scenes WHERE id = ?', [req.params.id]);
    if (!existing) return res.json({ ok: true });

    if (existing.user_id) {
      if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'Sem acesso.' });
    } else if (existing.campaign_id) {
      const member = await requireCampaignMember(existing.campaign_id, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso à campanha.' });
      if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode salvar o cenário.' });
      // MVP: qualquer membro pode deletar; depois restringe para GM
    } else {
      return res.status(403).json({ error: 'Sem acesso.' });
    }

    await run('DELETE FROM scenes WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao excluir cenário.' });
  }
});

module.exports = { scenesRouter };
