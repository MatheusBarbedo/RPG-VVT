const { get } = require('./db');


async function isCampaignMember(campaignId, userId) {
  const row = await get(
    'SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?',
    [campaignId, userId]
  );
  return row || null; // {role}
}

async function getSceneAccess(sceneId, userId) {
  // returns { mode: 'personal'|'campaign', campaignId?, role? } or null
  const scene = await get('SELECT id, user_id, campaign_id FROM scenes WHERE id = ?', [sceneId]);
  if (!scene) return null;

  if (scene.user_id) {
    if (scene.user_id !== userId) return null;
    return { mode: 'personal' };
  }
  if (scene.campaign_id) {
    const member = await isCampaignMember(scene.campaign_id, userId);
    if (!member) return null;
    return { mode: 'campaign', campaignId: scene.campaign_id, role: member.role };
  }
  return null;
}

module.exports = { isCampaignMember, getSceneAccess };


async function isBanned(campaignId, userId) {
  const row = await get('SELECT 1 as x FROM campaign_bans WHERE campaign_id = ? AND user_id = ?', [campaignId, userId]);
  return !!row;
}

async function requireCampaignMember(campaignId, userId) {
  if (await isBanned(campaignId, userId)) return null;
  return await isCampaignMember(campaignId, userId);
}

function isGM(role) {
  return String(role || '').toUpperCase() === 'GM';
}

module.exports.isBanned = isBanned;
module.exports.requireCampaignMember = requireCampaignMember;
module.exports.isGM = isGM;
