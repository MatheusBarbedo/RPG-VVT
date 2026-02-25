function onClickIf(id, fn){ const el=document.getElementById(id); if(el) el.onclick=fn; return el; }
const campId = qs('id');
const campTitle = document.getElementById('campTitle');
const roleBadge = document.getElementById('roleBadge');
const joinCodeBadge = document.getElementById('joinCodeBadge');

const membersList = document.getElementById('membersList');
const bansList = document.getElementById('bansList');
const bansEmpty = document.getElementById('bansEmpty');

const folderSelect = document.getElementById('folderSelect');
const handoutSelect = document.getElementById('handoutSelect');
const handoutTitle = document.getElementById('handoutTitle');
const handoutContent = document.getElementById('handoutContent');

let role = 'PLAYER';
let folders = [];
let handouts = [];
let currentHandoutId = null;

function isGM() { return role === 'GM'; }

function selectedCampaignFromStorage() {
  try { return JSON.parse(localStorage.getItem('vtt_campaign') || 'null'); } catch { return null; }
}

function renderMembers(data) {
  if (!membersList) return;
  membersList.innerHTML = '';
  for (const m of data.members) {
    const item = document.createElement('div');
    item.className = 'list-item';
    const canManage = isGM() && m.role !== 'GM';
    item.innerHTML = `
      <div class="list-item-main">
        <div class="list-title">${escapeHtml(m.username)} <span class="badge">${escapeHtml(m.role)}</span></div>
        <div class="list-subtitle">Entrou: ${formatDateTime(m.created_at)}</div>
      </div>
      <div class="list-item-actions">
        ${canManage ? `<button class="btn btn-secondary" data-remove="${m.user_id}">Remover</button>
                      <button class="btn btn-danger" data-ban="${m.user_id}">Banir</button>` : ''}
      </div>
    `;
    const rm = item.querySelector('[data-remove]');
    const bn = item.querySelector('[data-ban]');
    if (rm) rm.onclick = async () => {
      if (!confirm('Remover membro?')) return;
      try { await Api.request(`/api/campaigns/${encodeURIComponent(campId)}/members/${encodeURIComponent(m.user_id)}`, { method: 'DELETE' }); toast('Removido.'); await loadMembers(); }
      catch(e){ toast(e.message); }
    };
    if (bn) bn.onclick = async () => {
      const confirmText = prompt('Para confirmar o ban, digite BAN');
      if (confirmText !== 'BAN') return;
      try { await Api.request(`/api/campaigns/${encodeURIComponent(campId)}/ban/${encodeURIComponent(m.user_id)}`, { method: 'POST' }); toast('Banido.'); await loadMembers(); }
      catch(e){ toast(e.message); }
    };
    membersList.appendChild(item);
  }

  if (!bansList) return;
  bansList.innerHTML = '';
  bansEmpty.classList.toggle('hidden', (data.bans?.length || 0) > 0);
  for (const b of (data.bans || [])) {
    const item = document.createElement('div');
    item.className = 'list-item';
    item.innerHTML = `
      <div class="list-item-main">
        <div class="list-title">${escapeHtml(b.username)}</div>
        <div class="list-subtitle">Banido: ${formatDateTime(b.created_at)}</div>
      </div>
      <div class="list-item-actions">
        ${isGM() ? `<button class="btn btn-secondary" data-unban="${b.user_id}">Desbanir</button>` : ''}
      </div>
    `;
    const ub = item.querySelector('[data-unban]');
    if (ub) ub.onclick = async () => {
      if (!confirm('Desbanir usuário?')) return;
      try { await Api.request(`/api/campaigns/${encodeURIComponent(campId)}/ban/${encodeURIComponent(b.user_id)}`, { method: 'DELETE' }); toast('Desbanido.'); await loadMembers(); }
      catch(e){ toast(e.message); }
    };
    bansList.appendChild(item);
  }
}

async function loadMembers() {
  const data = await Api.request(`/api/campaigns/${encodeURIComponent(campId)}/members`);
  renderMembers(data);
}

function rebuildFolderSelect() {
  folderSelect.innerHTML = '';
  const optRoot = document.createElement('option');
  optRoot.value = '';
  optRoot.textContent = '(Sem pasta)';
  folderSelect.appendChild(optRoot);
  for (const f of folders) {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.name;
    folderSelect.appendChild(opt);
  }
}

function rebuildHandoutSelect() {
  handoutSelect.innerHTML = '';
  for (const h of handouts) {
    const opt = document.createElement('option');
    opt.value = h.id;
    opt.textContent = h.title;
    handoutSelect.appendChild(opt);
  }
  if (handouts.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '(Nenhum handout)';
    handoutSelect.appendChild(opt);
  }
}

function loadHandoutToForm(id) {
  const h = handouts.find(x => x.id === id);
  if (!h) {
    currentHandoutId = null;
    handoutTitle.value = '';
    handoutContent.value = '';
    folderSelect.value = '';
    return;
  }
  currentHandoutId = h.id;
  handoutTitle.value = h.title;
  handoutContent.value = h.content;
  folderSelect.value = h.folder_id || '';
}

function applyRoleUI() {
  document.getElementById('btnNewFolder').disabled = !isGM();
  document.getElementById('btnNewHandout').disabled = !isGM();
  document.getElementById('btnSaveHandout').disabled = !isGM();
  document.getElementById('btnDeleteHandout').disabled = !isGM();
  handoutTitle.disabled = !isGM();
  handoutContent.disabled = !isGM();
  folderSelect.disabled = !isGM();
}

async function loadHandouts() {
  const res = await Api.request(`/api/handouts/${encodeURIComponent(campId)}`);
  folders = res.folders || [];
  handouts = res.handouts || [];
  role = res.role || role;

  rebuildFolderSelect();
  rebuildHandoutSelect();
  applyRoleUI();

  if (!currentHandoutId && handouts.length > 0) currentHandoutId = handouts[0].id;
  if (currentHandoutId) handoutSelect.value = currentHandoutId;
  loadHandoutToForm(currentHandoutId);
}

handoutSelect.onchange = () => {
  loadHandoutToForm(handoutSelect.value);
};

document.getElementById('btnNewFolder').onclick = async () => {
  const name = prompt('Nome da pasta', 'Nova pasta');
  if (!name) return;
  try {
    await Api.request(`/api/handouts/${encodeURIComponent(campId)}/folders`, { method: 'POST', body: { name } });
    toast('Pasta criada.');
    await loadHandouts();
  } catch (e) { toast(e.message); }
};

document.getElementById('btnNewHandout').onclick = async () => {
  const title = prompt('Título', 'Novo handout');
  if (!title) return;
  try {
    const created = await Api.request(`/api/handouts/${encodeURIComponent(campId)}`, { method: 'POST', body: { title, content: '', folder_id: folderSelect.value || null } });
    toast('Handout criado.');
    await loadHandouts();
    currentHandoutId = created.id;
    await loadHandouts();
    handoutSelect.value = currentHandoutId;
    loadHandoutToForm(currentHandoutId);
  } catch (e) { toast(e.message); }
};

document.getElementById('btnSaveHandout').onclick = async () => {
  if (!currentHandoutId) return;
  try {
    await Api.request(`/api/handouts/${encodeURIComponent(campId)}/${encodeURIComponent(currentHandoutId)}`, {
      method: 'PUT',
      body: { title: handoutTitle.value, content: handoutContent.value, folder_id: folderSelect.value || null }
    });
    toast('Salvo.');
    await loadHandouts();
  } catch (e) { toast(e.message); }
};

document.getElementById('btnDeleteHandout').onclick = async () => {
  if (!currentHandoutId) return;
  if (!confirm('Deletar handout?')) return;
  try {
    await Api.request(`/api/handouts/${encodeURIComponent(campId)}/${encodeURIComponent(currentHandoutId)}`, { method: 'DELETE' });
    toast('Deletado.');
    currentHandoutId = null;
    await loadHandouts();
  } catch (e) { toast(e.message); }
};

// Export / Import
document.getElementById('btnExportCamp').onclick = async () => {
  try {
    const json = await Api.request(`/api/campaigns/${encodeURIComponent(campId)}/export`);
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `campaign_${campId}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (e) { toast(e.message); }
};

document.getElementById('fileImportCamp').onchange = async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    const created = await Api.request('/api/campaigns/import', { method: 'POST', body: payload });
    localStorage.setItem('vtt_campaign', JSON.stringify(created));
    toast('Importado! Selecione no lobby.');
    location.href = '/';
  } catch (e) { toast('Falha ao importar: ' + e.message); }
  finally { ev.target.value = ''; }
};

// Chat
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const btnSendChat = document.getElementById('btnSendChat');
if (btnSendChat) btnSendChat.onclick = sendChat;
if (chatInput) chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
});

function appendChat(msg) {
  const div = document.createElement('div');
  div.style.padding = '6px 0';
  div.innerHTML = `<b>${escapeHtml(msg.username)}</b> <span style="color:var(--muted);font-size:12px;">${formatDateTime(msg.created_at)}</span><br/>${escapeHtml(msg.message)}`;
  if (!chatMessages) return;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function loadChat() {
  const rows = await Api.request(`/api/chat/${encodeURIComponent(campId)}`);
  chatMessages.innerHTML = '';
  rows.forEach(appendChat);
}

function parseRoll(input) {
  // /roll 1d20+5 [adv|dis]
  const m = input.trim().match(/^\/roll\s+(\d+)d(\d+)([+-]\d+)?(\s+(adv|dis))?$/i);
  if (!m) return null;
  const n = Math.min(50, Math.max(1, Number(m[1])));
  const sides = Math.min(1000, Math.max(2, Number(m[2])));
  const mod = m[3] ? Number(m[3]) : 0;
  const mode = (m[5] || '').toLowerCase();

  function rollOnce() {
    let total = 0;
    let rolls = [];
    for (let i=0;i<n;i++){
      const r = Math.floor(Math.random()*sides)+1;
      rolls.push(r);
      total += r;
    }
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

const socket = io({ auth: { token: Api.getToken() } });
socket.on('connect', () => {
  socket.emit('campaign:join', { campaignId: campId });
});
socket.on('chat:message', (msg) => appendChat(msg));
socket.on('campaign:presence', ({ campaignId, online }) => {
  if (campaignId !== campId) return;
  // Atualiza lista de membros sem precisar dar refresh
  loadMembers().catch(()=>{});
});

async function sendChat() {
  const text = chatInput.value.trim();
  if (!text) return;

  let out = text;
  const parsed = parseRoll(text);
  if (parsed) out = parsed.text;

  socket.emit('chat:send', { campaignId: campId, message: out });
  chatInput.value = '';
}

async function init() {
  const c = selectedCampaignFromStorage();
  if (c?.id === campId) {
    campTitle.textContent = c.name;
    joinCodeBadge.textContent = `Código: ${c.join_code}`;
    roleBadge.textContent = `Role: ${c.role}`;
    role = c.role;
  } else {
    campTitle.textContent = 'Campanha';
  }

  await loadMembers();
  await loadHandouts();
  await loadChat();
}

init().catch(e => toast(e.message));
