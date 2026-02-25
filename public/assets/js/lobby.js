const sheetsList = document.getElementById('sheetsList');
const scenesList = document.getElementById('scenesList');
const campaignsList = document.getElementById('campaignsList');

const sheetsEmpty = document.getElementById('sheetsEmpty');
const scenesEmpty = document.getElementById('scenesEmpty');
const campaignsEmpty = document.getElementById('campaignsEmpty');

const btnNewSheet = document.getElementById('btnNewSheet');
const btnNewScene = document.getElementById('btnNewScene');

const userBadge = document.getElementById('userBadge');
const campBadge = document.getElementById('campBadge');
const sceneScope = document.getElementById('sceneScope');

const btnOpenAuth = document.getElementById('btnOpenAuth') || document.getElementById('btnOpenAuthTop');
const btnLogout = document.getElementById('btnLogout') || document.getElementById('btnLogoutTop');

const btnOpenCampaigns = document.getElementById('btnOpenCampaigns');
const btnClearCampaign = document.getElementById('btnClearCampaign');

const authModalId = 'authModal';
const campModalId = 'campModal';

const btnCloseAuth = document.getElementById('btnCloseAuth');
if (btnCloseAuth) btnCloseAuth.onclick = () => closeModal(authModalId);

const btnCloseCamp = document.getElementById('btnCloseCamp');
if (btnCloseCamp) btnCloseCamp.onclick = () => closeModal(campModalId);

if (btnOpenAuth) btnOpenAuth.onclick = () => openModal(authModalId);
if (btnOpenCampaigns) btnOpenCampaigns.onclick = () => openModal(campModalId);

function getUser() {
  try { return JSON.parse(localStorage.getItem('vtt_user') || 'null'); } catch { return null; }
}
function getSelectedCampaign() {
  try { return JSON.parse(localStorage.getItem('vtt_campaign') || 'null'); } catch { return null; }
}
function setSelectedCampaign(c) {
  if (!c) localStorage.removeItem('vtt_campaign');
  else localStorage.setItem('vtt_campaign', JSON.stringify(c));
}

function isAuthed() { return !!Api.getToken(); }

function syncTopbarAuthUI() {
  const u = getUser();
  const authed = isAuthed() && u;

  const userBadgeTop = document.getElementById('userBadgeTop');
  const btnOpenAuthTop = document.getElementById('btnOpenAuthTop');
  const btnLogoutTop = document.getElementById('btnLogoutTop');

  if (userBadgeTop) userBadgeTop.textContent = authed ? u.username : 'Não logado';
  if (btnOpenAuthTop) btnOpenAuthTop.classList.toggle('hidden', !!authed);
  if (btnLogoutTop) btnLogoutTop.classList.toggle('hidden', !authed);
}

function syncAuthUI() {
  const u = getUser();
  const authed = isAuthed() && u;

  if (userBadge) userBadge.textContent = authed ? `Logado: ${u.username}` : 'Não logado';
  if (btnLogout) btnLogout.classList.toggle('hidden', !authed);
  if (btnNewSheet) btnNewSheet.disabled = !authed;
  if (btnNewScene) btnNewScene.disabled = !authed;
  if (btnOpenCampaigns) btnOpenCampaigns.disabled = !authed;

  const camp = getSelectedCampaign();
  const hasCamp = authed && camp;

  if (campBadge) campBadge.classList.toggle('hidden', !hasCamp);
  if (btnClearCampaign) btnClearCampaign.classList.toggle('hidden', !hasCamp);

  if (hasCamp) {
    if (campBadge) campBadge.textContent = `Campanha: ${camp.name} (${camp.role}) • código: ${camp.join_code}`;
    if (sceneScope) sceneScope.textContent = 'Campanha';
  } else {
    if (sceneScope) sceneScope.textContent = 'Pessoal';
  }

  if (sheetsEmpty) sheetsEmpty.textContent = authed ? 'Nenhuma ficha criada.' : 'Faça login para ver suas fichas.';
  if (scenesEmpty) scenesEmpty.textContent = authed ? 'Nenhum cenário criado.' : 'Faça login para ver seus cenários.';
  if (campaignsEmpty) campaignsEmpty.textContent = authed ? 'Nenhuma campanha (crie ou entre).' : 'Faça login para ver campanhas.';

  syncTopbarAuthUI();
}

if (btnLogout) btnLogout.onclick = () => {
  Api.clearToken();
  localStorage.removeItem('vtt_user');
  localStorage.removeItem('vtt_campaign');
  syncAuthUI();
  renderAll();
};

const btnLoginEl = document.getElementById('btnLogin');
if (btnLoginEl) btnLoginEl.onclick = async () => {
  try {
    const username = document.getElementById('authUser')?.value || '';
    const password = document.getElementById('authPass')?.value || '';
    const res = await Api.request('/api/auth/login', { method: 'POST', body: { username, password }, auth: false });
    Api.setToken(res.token);
    localStorage.setItem('vtt_user', JSON.stringify(res.user));
    toast('Logado!');
    closeModal(authModalId);
    syncAuthUI();
    renderAll();
  } catch (e) { toast(e.message); }
};

const btnRegisterEl = document.getElementById('btnRegister');
if (btnRegisterEl) btnRegisterEl.onclick = async () => {
  try {
    const username = document.getElementById('authUser')?.value || '';
    const password = document.getElementById('authPass')?.value || '';
    const res = await Api.request('/api/auth/register', { method: 'POST', body: { username, password }, auth: false });
    Api.setToken(res.token);
    localStorage.setItem('vtt_user', JSON.stringify(res.user));
    toast('Cadastro ok!');
    closeModal(authModalId);
    syncAuthUI();
    renderAll();
  } catch (e) { toast(e.message); }
};

const btnCreateCamp = document.getElementById('btnCreateCamp');
if (btnCreateCamp) btnCreateCamp.onclick = async () => {
  try {
    const name = document.getElementById('newCampName')?.value || 'Nova campanha';
    const created = await Api.request('/api/campaigns', { method: 'POST', body: { name } });
    toast('Campanha criada!');
    const input = document.getElementById('newCampName');
    if (input) input.value = '';
    await renderCampaigns();
    setSelectedCampaign(created);
    syncAuthUI();
    renderScenes();
  } catch (e) { toast(e.message); }
};

const btnJoinCamp = document.getElementById('btnJoinCamp');
if (btnJoinCamp) btnJoinCamp.onclick = async () => {
  try {
    const joinCode = document.getElementById('joinCode')?.value || '';
    const joined = await Api.request('/api/campaigns/join', { method: 'POST', body: { joinCode } });
    toast('Entrou na campanha!');
    const input = document.getElementById('joinCode');
    if (input) input.value = '';
    await renderCampaigns();
    setSelectedCampaign(joined);
    syncAuthUI();
    renderScenes();
  } catch (e) { toast(e.message); }
};

if (btnClearCampaign) btnClearCampaign.onclick = () => {
  setSelectedCampaign(null);
  syncAuthUI();
  renderScenes();
};

if (btnNewSheet) btnNewSheet.onclick = async () => {
  try {
    const created = await Api.request('/api/sheets', { method: 'POST', body: { name: 'Nova ficha', data: defaultSheetData() } });
    location.href = `/sheet.html?id=${encodeURIComponent(created.id)}`;
  } catch (e) { toast(e.message); }
};

if (btnNewScene) btnNewScene.onclick = async () => {
  try {
    const camp = getSelectedCampaign();
    const body = { name: 'Novo cenário', data: defaultSceneData() };
    if (camp?.id) body.campaignId = camp.id;
    const created = await Api.request('/api/scenes', { method: 'POST', body });
    location.href = `/scene.html?id=${encodeURIComponent(created.id)}`;
  } catch (e) { toast(e.message); }
};

function defaultSheetData() {
  return {
    playerName: '',
    characterName: '',
    system: 'Custom',
    notes: '',
    attrs: { FOR: 10, DES: 10, CON: 10, INT: 10, SAB: 10, CAR: 10 },
    hp: { current: 10, max: 10 },
    inventory: []
  };
}

function defaultSceneData() {
  return {
    map: null,
    tokens: [
      { id: crypto.randomUUID?.() || String(Date.now()), name: 'Player', x: 220, y: 220, r: 22 }
    ]
  };
}

async function renderCampaigns() {
  if (!campaignsList) return;
  campaignsList.innerHTML = '';
  if (!isAuthed()) { if (campaignsEmpty) campaignsEmpty.classList.remove('hidden'); return; }

  try {
    const rows = await Api.request('/api/campaigns');
    if (campaignsEmpty) campaignsEmpty.classList.toggle('hidden', rows.length > 0);
    const selected = getSelectedCampaign();

    for (const c of rows) {
      const item = document.createElement('div');
      item.className = 'list-item';
      const selectedMark = selected?.id === c.id ? '✅ ' : '';
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-title">${selectedMark}${escapeHtml(c.name)}</div>
          <div class="list-subtitle">Role: ${escapeHtml(c.role)} • Código: ${escapeHtml(c.join_code)} • Atualizado: ${formatDateTime(c.updated_at)}</div>
        </div>
        <div class="list-item-actions">
          <button class="btn btn-secondary" data-use="${c.id}">Usar</button>
          <a class="btn btn-secondary" href="/campaign.html?id=${encodeURIComponent(c.id)}">Abrir</a>
          <a class="btn btn-primary" href="/table.html?id=${encodeURIComponent(c.id)}">Entrar na mesa</a>
          ${c.role === 'GM'
            ? `<button class="btn btn-danger" data-delcamp="${c.id}">Deletar</button>`
            : `<button class="btn btn-danger" data-leave="${c.id}">Sair</button>`
          }
        </div>
      `;

      const useBtn = item.querySelector('[data-use]');
      if (useBtn) useBtn.onclick = () => { setSelectedCampaign(c); syncAuthUI(); renderScenes(); };

      const delBtn = item.querySelector('[data-delcamp]');
      const leaveBtn = item.querySelector('[data-leave]');

      if (delBtn) delBtn.onclick = async () => {
        const confirmText = prompt('Para confirmar, digite DELETE');
        if (confirmText !== 'DELETE') return;
        try {
          await Api.request(`/api/campaigns/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
          if (getSelectedCampaign()?.id === c.id) setSelectedCampaign(null);
          toast('Campanha deletada.');
          syncAuthUI();
          renderAll();
        } catch (e) { toast(e.message); }
      };

      if (leaveBtn) leaveBtn.onclick = async () => {
        if (!confirm('Sair da campanha?')) return;
        try {
          await Api.request(`/api/campaigns/${encodeURIComponent(c.id)}/leave`, { method: 'DELETE' });
          if (getSelectedCampaign()?.id === c.id) setSelectedCampaign(null);
          toast('Saiu.');
          syncAuthUI();
          renderAll();
        } catch (e) { toast(e.message); }
      };

      campaignsList.appendChild(item);
    }
  } catch (e) { toast(e.message); }
}

async function renderSheets() {
  if (!sheetsList) return;
  sheetsList.innerHTML = '';
  if (!isAuthed()) { if (sheetsEmpty) sheetsEmpty.classList.remove('hidden'); return; }

  try {
    const rows = await Api.request('/api/sheets');
    if (sheetsEmpty) sheetsEmpty.classList.toggle('hidden', rows.length > 0);

    for (const s of rows) {
      const item = document.createElement('div');
      item.className = 'list-item';
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-title">${escapeHtml(s.name)}</div>
          <div class="list-subtitle">Atualizado: ${formatDateTime(s.updated_at)}</div>
        </div>
        <div class="list-item-actions">
          <a class="btn btn-secondary" href="/sheet.html?id=${encodeURIComponent(s.id)}">Abrir</a>
          <button class="btn btn-danger" data-del="${s.id}">Excluir</button>
        </div>
      `;
      const del = item.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        if (!confirm('Excluir ficha?')) return;
        try { await Api.request('/api/sheets/' + encodeURIComponent(s.id), { method: 'DELETE' }); renderSheets(); }
        catch (e) { toast(e.message); }
      };
      sheetsList.appendChild(item);
    }
  } catch (e) { toast(e.message); }
}

async function renderScenes() {
  if (!scenesList) return;
  scenesList.innerHTML = '';
  if (!isAuthed()) { if (scenesEmpty) scenesEmpty.classList.remove('hidden'); return; }

  try {
    const camp = getSelectedCampaign();
    const query = camp?.id ? `?campaignId=${encodeURIComponent(camp.id)}` : '';
    const rows = await Api.request('/api/scenes' + query);

    if (scenesEmpty) scenesEmpty.classList.toggle('hidden', rows.length > 0);

    for (const sc of rows) {
      const item = document.createElement('div');
      item.className = 'list-item';
      item.innerHTML = `
        <div class="list-item-main">
          <div class="list-title">${escapeHtml(sc.name)}</div>
          <div class="list-subtitle">Atualizado: ${formatDateTime(sc.updated_at)}</div>
        </div>
        <div class="list-item-actions">
          <a class="btn btn-secondary" href="/scene.html?id=${encodeURIComponent(sc.id)}">Abrir</a>
          <button class="btn btn-danger" data-del="${sc.id}">Excluir</button>
        </div>
      `;
      const del = item.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        if (!confirm('Excluir cenário?')) return;
        try { await Api.request('/api/scenes/' + encodeURIComponent(sc.id), { method: 'DELETE' }); renderScenes(); }
        catch (e) { toast(e.message); }
      };
      scenesList.appendChild(item);
    }
  } catch (e) { toast(e.message); }
}

async function renderAll() {
  await renderCampaigns();
  await renderScenes();
  await renderSheets();
}

syncAuthUI();
renderAll();
