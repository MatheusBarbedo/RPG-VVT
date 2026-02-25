const express = require('express');
const { v4: uuid } = require('uuid');
const bcrypt = require('bcryptjs');
const { get, run } = require('../db');
const { signToken } = require('../auth');

const authRouter = express.Router();

function normUsername(username) {
  return String(username || '').trim().toLowerCase();
}

authRouter.post('/register', async (req, res) => {
  try {
    const username = normUsername(req.body.username);
    const password = String(req.body.password || '');

    if (!username || username.length < 3) return res.status(400).json({ error: 'Username inválido (mín 3).' });
    if (!password || password.length < 4) return res.status(400).json({ error: 'Senha inválida (mín 4).' });

    const existing = await get('SELECT id FROM users WHERE username = ?', [username]);
    if (existing) return res.status(409).json({ error: 'Usuário já existe.' });

    const id = uuid();
    const password_hash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();

    await run('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)',
      [id, username, password_hash, now]);

    const token = signToken({ id, username });
    res.json({ token, user: { id, username } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao registrar.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    const username = normUsername(req.body.username);
    const password = String(req.body.password || '');

    const user = await get('SELECT id, username, password_hash FROM users WHERE username = ?', [username]);
    if (!user) return res.status(401).json({ error: 'Credenciais inválidas.' });

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Credenciais inválidas.' });

    const token = signToken({ id: user.id, username: user.username });
    res.json({ token, user: { id: user.id, username: user.username } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao logar.' });
  }
});

module.exports = { authRouter };
