const express = require('express');
const { v4: uuid } = require('uuid');
const { all, get, run } = require('../db');
const { authMiddleware } = require('../auth');
const { getSceneAccess, isGM } = require('../access');

const snapshotsRouter = express.Router();
snapshotsRouter.use(authMiddleware);

snapshotsRouter.get('/:sceneId', async (req, res) => {
  try {
    const sceneId = req.params.sceneId;
    const access = await getSceneAccess(sceneId, req.user.id);
    if (!access) return res.status(403).json({ error: 'Sem acesso.' });

    const rows = await all('SELECT id, label, created_at FROM scene_snapshots WHERE scene_id = ? ORDER BY created_at DESC', [sceneId]);
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar snapshots.' });
  }
});

snapshotsRouter.post('/:sceneId', async (req, res) => {
  try {
    const sceneId = req.params.sceneId;
    const access = await getSceneAccess(sceneId, req.user.id);
    if (!access) return res.status(403).json({ error: 'Sem acesso.' });
    if (access.mode === 'campaign' && !isGM(access.role)) return res.status(403).json({ error: 'Apenas GM pode criar snapshot.' });

    const scene = await get('SELECT data_json FROM scenes WHERE id = ?', [sceneId]);
    if (!scene) return res.status(404).json({ error: 'Cenário não encontrado.' });

    const id = uuid();
    const label = String(req.body.label || 'Snapshot').trim();
    const now = new Date().toISOString();

    await run('INSERT INTO scene_snapshots (id, scene_id, label, data_json, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, sceneId, label, scene.data_json, now]);

    res.status(201).json({ id, label, created_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar snapshot.' });
  }
});

snapshotsRouter.post('/:sceneId/restore/:snapshotId', async (req, res) => {
  try {
    const sceneId = req.params.sceneId;
    const snapId = req.params.snapshotId;
    const access = await getSceneAccess(sceneId, req.user.id);
    if (!access) return res.status(403).json({ error: 'Sem acesso.' });
    if (access.mode === 'campaign' && !isGM(access.role)) return res.status(403).json({ error: 'Apenas GM pode restaurar.' });

    const snap = await get('SELECT data_json FROM scene_snapshots WHERE id = ? AND scene_id = ?', [snapId, sceneId]);
    if (!snap) return res.status(404).json({ error: 'Snapshot não encontrado.' });

    const now = new Date().toISOString();
    await run('UPDATE scenes SET data_json = ?, updated_at = ? WHERE id = ?', [snap.data_json, now, sceneId]);

    res.json({ ok: true, data: JSON.parse(snap.data_json) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao restaurar.' });
  }
});

module.exports = { snapshotsRouter };
