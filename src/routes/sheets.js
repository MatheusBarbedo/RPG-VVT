const express = require('express');
const { v4: uuid } = require('uuid');
const { all, get, run } = require('../db');
const { authMiddleware } = require('../auth');

const sheetsRouter = express.Router();
sheetsRouter.use(authMiddleware);

sheetsRouter.get('/', async (req, res) => {
  try {
    const rows = await all(
      'SELECT id, name, created_at, updated_at FROM sheets WHERE user_id = ? ORDER BY updated_at DESC',
      [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar fichas.' });
  }
});

sheetsRouter.get('/:id', async (req, res) => {
  try {
    const row = await get(
      'SELECT id, name, data_json, created_at, updated_at FROM sheets WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!row) return res.status(404).json({ error: 'Ficha não encontrada.' });
    res.json({ ...row, data: JSON.parse(row.data_json) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao obter ficha.' });
  }
});

sheetsRouter.post('/', async (req, res) => {
  try {
    const id = uuid();
    const name = String(req.body.name || 'Nova ficha').trim();
    const data = req.body.data || {};
    const now = new Date().toISOString();

    await run(
      'INSERT INTO sheets (id, user_id, name, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, req.user.id, name, JSON.stringify(data), now, now]
    );

    res.status(201).json({ id, name, created_at: now, updated_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar ficha.' });
  }
});

sheetsRouter.put('/:id', async (req, res) => {
  try {
    const existing = await get('SELECT id FROM sheets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    if (!existing) return res.status(404).json({ error: 'Ficha não encontrada.' });

    const name = String(req.body.name || 'Ficha').trim();
    const data = req.body.data || {};
    const now = new Date().toISOString();

    await run('UPDATE sheets SET name = ?, data_json = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [name, JSON.stringify(data), now, req.params.id, req.user.id]);

    res.json({ id: req.params.id, name, updated_at: now });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao salvar ficha.' });
  }
});

sheetsRouter.delete('/:id', async (req, res) => {
  try {
    await run('DELETE FROM sheets WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao excluir ficha.' });
  }
});

module.exports = { sheetsRouter };
