const campaignId = qs('id');

const tableTitle = document.getElementById('tableTitle');
const roleBadge = document.getElementById('roleBadge');
const sceneStatus = document.getElementById('sceneStatus');

const onlineList = document.getElementById('onlineList');
const onlineEmpty = document.getElementById('onlineEmpty');

const sceneFrame = document.getElementById('sceneFrame');
const activeSceneSelect = document.getElementById('activeSceneSelect');
const btnSetActive = document.getElementById('btnSetActive');

const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
document.getElementById('btnSendChat').onclick = sendChat;
chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });

let role = 'PLAYER';

function getSelectedCampaign() {
  try { return JSON.parse(localStorage.getItem('vtt_campaign') || 'null'); } catch { return null; }
}
function isGM(){ return String(role).toUpperCase() === 'GM'; }

function applyViewMode(){
  const isPlayer = String(role).toUpperCase() !== 'GM';
  document.body.classList.toggle('player-view', isPlayer);
  // player não define cenário ativo
  const sel = document.getElementById('activeSceneSelect');
  const btn = document.getElementById('btnSetActive');
  if (sel) sel.disabled = isPlayer;
  if (btn) btn.disabled = isPlayer;
}


function renderOnline(list){
  onlineList.innerHTML = '';
  onlineEmpty.classList.toggle('hidden', (list?.length || 0) > 0);

  (list || []).forEach(p => {
    const item = document.createElement('div');
    item.className = 'list-item';
    item.innerHTML = `
      <div class="list-item-main">
        <div class="list-title">${escapeHtml(p.username)}</div>
        <div class="list-subtitle">Entrou: ${formatDateTime(p.joinedAt)}</div>
      </div>
    `;
    onlineList.appendChild(item);
  });
}

function appendChat(msg) {
  const div = document.createElement('div');
  div.style.padding = '6px 0';
  div.innerHTML = `<b>${escapeHtml(msg.username)}</b> <span style="color:var(--muted);font-size:12px;">${formatDateTime(msg.created_at)}</span><br/>${escapeHtml(msg.message)}`;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function loadChat() {
  const rows = await Api.request(`/api/chat/${encodeURIComponent(campaignId)}`);
  chatMessages.innerHTML = '';
  rows.forEach(appendChat);
}

function parseRoll(input) {
  const m = input.trim().match(/^\/roll\s+(\d+)d(\d+)([+-]\d+)?(\s+(adv|dis))?$/i);
  if (!m) return null;
  const n = Math.min(50, Math.max(1, Number(m[1])));
  const sides = Math.min(1000, Math.max(2, Number(m[2])));
  const mod = m[3] ? Number(m[3]) : 0;
  const mode = (m[5] || '').toLowerCase();

  function rollOnce() {
    let total = 0; let rolls = [];
    for (let i=0;i<n;i++){ const r = Math.floor(Math.random()*sides)+1; rolls.push(r); total += r; }
    total += mod;
    return { total, rolls };
  }

  if (mode === 'adv' || mode === 'dis') {
    const a = rollOnce(); const b = rollOnce();
    const pick = (mode === 'adv') ? (a.total >= b.total ? a : b) : (a.total <= b.total ? a : b);
    return { text: `${n}d${sides}${mod? (mod>0?`+${mod}`:`${mod}`):''} ${mode.toUpperCase()} => ${pick.total} (rolls: ${pick.rolls.join(', ')})` };
  }

  const r = rollOnce();
  return { text: `${n}d${sides}${mod? (mod>0?`+${mod}`:`${mod}`):''} => ${r.total} (rolls: ${r.rolls.join(', ')})` };
}

async function sendChat() {
  const text = chatInput.value.trim();
  if (!text) return;

  let out = text;
  const parsed = parseRoll(text);
  if (parsed) out = parsed.text;

  socket.emit('chat:send', { campaignId, message: out });
  chatInput.value = '';
}

async function loadScenesList() {
  const scenes = await Api.request(`/api/scenes?campaignId=${encodeURIComponent(campaignId)}`);
  activeSceneSelect.innerHTML = '';

  const opt0 = document.createElement('option');
  opt0.value = '';
  opt0.textContent = '(nenhum cenário ativo)';
  activeSceneSelect.appendChild(opt0);

  scenes.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.name;
    activeSceneSelect.appendChild(opt);
  });
}

function setIframeScene(sceneId){
  const hint = document.getElementById('noSceneHint');
  if (hint) hint.classList.toggle('hidden', !!sceneId);

  if (!sceneId) {
    sceneFrame.src = 'about:blank';
    sceneStatus.textContent = 'Nenhum cenário ativo';
    return;
  }
  sceneFrame.src = `/scene.html?embed=1&id=${encodeURIComponent(sceneId)}`;
  sceneStatus.textContent = 'Cenário ativo';
}

btnSetActive.onclick = async () => {
  if (!isGM()) return toast('Só GM pode definir o cenário ativo.');
  const sceneId = activeSceneSelect.value || null;
  socket.emit('campaign:setActiveScene', { campaignId, sceneId });
};

const socket = io({ auth: { token: Api.getToken() } });

socket.on('connect', async () => {
  socket.emit('campaign:join', { campaignId });
});

socket.on('campaign:presence', ({ campaignId: cid, online }) => {
  if (cid !== campaignId) return;
  renderOnline(online);
});

socket.on('campaign:activeSceneChanged', ({ campaignId: cid, sceneId }) => {
  if (cid !== campaignId) return;
  activeSceneSelect.value = sceneId || '';
  setIframeScene(sceneId);
});

socket.on('chat:message', (msg) => appendChat(msg));

async function init() {
  const c = getSelectedCampaign();
  if (c?.id === campaignId) {
    tableTitle.textContent = `Lobby: ${c.name}`;
    role = c.role;
    roleBadge.textContent = `Role: ${role}`;
  }

  await loadScenesList();

  const active = await Api.request(`/api/campaigns/${encodeURIComponent(campaignId)}/active-scene`);
  role = active.role || role;
  roleBadge.textContent = `Role: ${role}`;
  btnSetActive.disabled = !isGM();
  applyViewMode();

  if (active.active_scene_id) {
    activeSceneSelect.value = active.active_scene_id;
    setIframeScene(active.active_scene_id);
  } else {
    setIframeScene(null);
  }

  await loadChat();
}

init().catch(e => toast(e.message));
