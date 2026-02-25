const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const sanitize = require('sanitize-filename');
const { v4: uuid } = require('uuid');
const { all, run, get } = require('../db');
const { authMiddleware } = require('../auth');
const { requireCampaignMember, isGM } = require('../access');

const assetsRouter = express.Router();
assetsRouter.use(authMiddleware);

function getUploadDir() {
  const d = process.env.UPLOAD_DIR || './data/uploads';
  return path.isAbsolute(d) ? d : path.join(process.cwd(), d);
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = getUploadDir();
    ensureDir(dir);
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const id = uuid();
    const safe = sanitize(file.originalname || 'file');
    cb(null, `${id}__${safe}`);
  }
});

const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } }); // 25MB

// list assets: /api/assets?campaignId=... or personal
assetsRouter.get('/', async (req, res) => {
  try {
    const campaignId = req.query.campaignId ? String(req.query.campaignId) : null;
    if (campaignId) {
      const member = await requireCampaignMember(campaignId, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso.' });
      const rows = await all('SELECT * FROM assets WHERE campaign_id = ? ORDER BY created_at DESC', [campaignId]);
      return res.json(rows);
    }
    const rows = await all('SELECT * FROM assets WHERE user_id = ? ORDER BY created_at DESC', [req.user.id]);
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar assets.' });
  }
});

// upload: /api/assets/upload?campaignId=...&kind=token
assetsRouter.post('/upload', upload.single('file'), async (req, res) => {
  try {
    const kind = String(req.query.kind || 'misc');
    const campaignId = req.query.campaignId ? String(req.query.campaignId) : null;

    if (!req.file) return res.status(400).json({ error: 'Arquivo não enviado.' });

    if (campaignId) {
      const member = await requireCampaignMember(campaignId, req.user.id);
      if (!member) return res.status(403).json({ error: 'Sem acesso.' });
      // MVP: qualquer membro pode upload. Se quiser, restrinja ao GM.
    }

    const id = uuid();
    const now = new Date().toISOString();

    await run(`
      INSERT INTO assets (id, campaign_id, user_id, kind, original_name, file_name, mime_type, size_bytes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      id,
      campaignId,
      campaignId ? null : req.user.id,
      kind,
      req.file.originalname,
      req.file.filename,
      req.file.mimetype,
      req.file.size,
      now
    ]);

    res.status(201).json({
      id,
      kind,
      campaign_id: campaignId,
      url: '/uploads/' + encodeURIComponent(req.file.filename),
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      size_bytes: req.file.size,
      created_at: now
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao enviar asset.' });
  }
});

module.exports = { assetsRouter, getUploadDir };
