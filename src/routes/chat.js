const express = require('express');
const { v4: uuid } = require('uuid');
const { all, run } = require('../db');
const { authMiddleware } = require('../auth');
const { requireCampaignMember } = require('../access');

const chatRouter = express.Router();
chatRouter.use(authMiddleware);

// history
chatRouter.get('/:campaignId', async (req, res) => {
  try {
    const campaignId = req.params.campaignId;
    const member = await requireCampaignMember(campaignId, req.user.id);
    if (!member) return res.status(403).json({ error: 'Sem acesso.' });

    const rows = await all(
      'SELECT id, user_id, username, message, created_at FROM chat_messages WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 200',
      [campaignId]
    );
    res.json(rows.reverse());
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao carregar chat.' });
  }
});

module.exports = { chatRouter };
