const express = require('express');
const { v4: uuid } = require('uuid');
const { all, get, run } = require('../db');
const { authMiddleware } = require('../auth');
const { requireCampaignMember, isGM } = require('../access');

const handoutsRouter = express.Router();
handoutsRouter.use(authMiddleware);

// list
handoutsRouter.get('/:campaignId', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });

    const folders = await all('SELECT * FROM handout_folders WHERE campaign_id = ? ORDER BY name ASC', [campaignId]);
    const handouts = await all('SELECT * FROM handouts WHERE campaign_id = ? ORDER BY updated_at DESC', [campaignId]);
    res.json({ folders, handouts, role: member.role });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar handouts.' });
  }
});

// create folder (GM)
handoutsRouter.post('/:campaignId/folders', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });
    if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode editar.' });

    const id = uuid();
    const name = String(req.body.name || 'Nova pasta').trim();
    const parent_id = req.body.parent_id ? String(req.body.parent_id) : null;
    const now = new Date().toISOString();

    await run('INSERT INTO handout_folders (id, campaign_id, parent_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, campaignId, parent_id, name, now, now]);

    res.status(201).json({ id, name, parent_id });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar pasta.' });
  }
});

// delete folder (GM) (also unassign handouts)
handoutsRouter.delete('/:campaignId/folders/:id', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });
    if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode editar.' });

    const id = req.params.id;
    await run('UPDATE handouts SET folder_id = NULL WHERE campaign_id = ? AND folder_id = ?', [campaignId, id]);
    await run('DELETE FROM handout_folders WHERE campaign_id = ? AND id = ?', [campaignId, id]);

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao deletar pasta.' });
  }
});

// create handout (GM)
handoutsRouter.post('/:campaignId', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });
    if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode editar.' });

    const id = uuid();
    const title = String(req.body.title || 'Novo handout').trim();
    const content = String(req.body.content || '');
    const folder_id = req.body.folder_id ? String(req.body.folder_id) : null;
    const now = new Date().toISOString();

    await run('INSERT INTO handouts (id, campaign_id, folder_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, campaignId, folder_id, title, content, now, now]);

    res.status(201).json({ id, title, folder_id });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar handout.' });
  }
});

// update handout (GM)
handoutsRouter.put('/:campaignId/:id', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });
    if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode editar.' });

    const id = req.params.id;
    const title = String(req.body.title || 'Handout').trim();
    const content = String(req.body.content || '');
    const folder_id = req.body.folder_id ? String(req.body.folder_id) : null;
    const now = new Date().toISOString();

    await run('UPDATE handouts SET title = ?, content = ?, folder_id = ?, updated_at = ? WHERE id = ? AND campaign_id = ?',
      [title, content, folder_id, now, id, campaignId]);

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao salvar handout.' });
  }
});

handoutsRouter.delete('/:campaignId/:id', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });
    if (!isGM(member.role)) return res.status(403).json({ error: 'Apenas GM pode editar.' });

    await run('DELETE FROM handouts WHERE id = ? AND campaign_id = ?', [req.params.id, campaignId]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao deletar handout.' });
  }
});

module.exports = { handoutsRouter };
