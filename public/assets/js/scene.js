\
const sceneId = qs('id');
const sceneTitle = document.getElementById('sceneTitle');
const sceneName = document.getElementById('sceneName');
const rtStatus = document.getElementById('rtStatus');

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let scene = null; // {id,name,data, access_role, campaign_id}
let accessRole = null;

let mapImg = null;
let tokenImages = new Map(); // tokenId -> Image

// view transform
let view = { x: 0, y: 0, zoom: 1 };
let isPanning = false;
let panStart = { x: 0, y: 0, vx: 0, vy: 0 };

// interaction
let selectedTokenId = null;
let draggingTokenId = null;
let dragOffsetWorld = { x: 0, y: 0 };
let isMeasuring = false;
let measureStart = null;
let measureEnd = null;

let tool = 'select'; // select | draw | fog | ruler | ping
let drawMode = 'pen'; // pen | rect | circle | text
let drawingActive = false;
let currentStroke = null;

let mouse = { x: 0, y: 0 };

const ui = {
  btnSave: document.getElementById('btnSaveScene'),
  btnAddToken: document.getElementById('btnAddToken'),
  fileMap: document.getElementById('fileMap')
};



function bindToolbar() {
  const flag = (el) => {
    if (!el) return false;
    if (el.dataset.bound === '1') return false;
    el.dataset.bound = '1';
    return true;
  };

  const toolSelect = document.getElementById('toolSelect');
  if (toolSelect && flag(toolSelect)) toolSelect.onchange = (e) => tool = e.target.value;

  const drawModeEl = document.getElementById('drawMode');
  if (drawModeEl && flag(drawModeEl)) drawModeEl.onchange = (e) => drawMode = e.target.value;

  const gridEnabled = document.getElementById('gridEnabled');
  if (gridEnabled && flag(gridEnabled)) gridEnabled.onchange = () => {
    if (!scene) return;
    scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };
    scene.data.grid.enabled = gridEnabled.checked;
    autosaveSoon(true);
  };

  const snapEnabled = document.getElementById('snapEnabled');
  if (snapEnabled && flag(snapEnabled)) snapEnabled.onchange = () => {
    if (!scene) return;
    scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };
    scene.data.grid.snap = snapEnabled.checked;
    autosaveSoon(true);
  };

  const gridSize = document.getElementById('gridSize');
  if (gridSize && flag(gridSize)) gridSize.onchange = () => {
    if (!scene) return;
    scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };
    const v = Number(gridSize.value);
    scene.data.grid.size = Math.max(10, Math.min(200, Number.isFinite(v) ? v : 70));
    autosaveSoon(true);
  };

  const btnMakeSnap = document.getElementById('btnMakeSnap');
  if (btnMakeSnap && flag(btnMakeSnap)) btnMakeSnap.onclick = async () => {
    if (!isGM()) return toast('Só GM.');
    const label = prompt('Label do snapshot', 'Snapshot');
    if (!label) return;
    try {
      await Api.request(`/api/snapshots/${encodeURIComponent(sceneId)}`, { method:'POST', body:{ label } });
      toast('Snapshot criado.');
      await loadSnapshots();
    } catch(e){ toast(e.message); }
  };

  const btnRestoreSnap = document.getElementById('btnRestoreSnap');
  if (btnRestoreSnap && flag(btnRestoreSnap)) btnRestoreSnap.onclick = async () => {
    if (!isGM()) return toast('Só GM.');
    const list = document.getElementById('snapList');
    const sid = list?.value;
    if (!sid) return;
    if (!confirm('Restaurar snapshot? Isso sobrescreve o cenário atual.')) return;
    try {
      const res = await Api.request(`/api/snapshots/${encodeURIComponent(sceneId)}/restore/${encodeURIComponent(sid)}`, { method:'POST' });
      scene.data = res.data;
      await afterDataLoaded();
    bindToolbar();
      toast('Restaurado.');
      emitSceneRefresh();
      autosaveSoon(true);
    } catch(e){ toast(e.message); }
  };

  const fileTokenImg = document.getElementById('fileTokenImg');
  if (fileTokenImg && flag(fileTokenImg)) fileTokenImg.onchange = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (!selectedTokenId) { toast('Selecione um token.'); ev.target.value=''; return; }
    try {
      const url = await uploadAsset(file, 'token');
      const t = scene.data.tokens.find(x=>x.id===selectedTokenId);
      if (t) {
        t.img = url;
        await loadTokenImage(t);
        toast('Imagem aplicada.');
        emitSceneSave();
        autosaveSoon(true);
      }
    } catch(e){ toast(e.message); }
    finally { ev.target.value=''; }
  };

  const btnSetOwnerMe = document.getElementById('btnSetOwnerMe');
  if (btnSetOwnerMe && flag(btnSetOwnerMe)) btnSetOwnerMe.onclick = () => {
    if (!selectedTokenId) return toast('Selecione um token.');
    const t = scene.data.tokens.find(x=>x.id===selectedTokenId);
    if (!t) return;
    toast('Solicitando posse do token...');
    socket.emit('scene:setTokenOwner', { sceneId, tokenId: selectedTokenId });
  };
}

// inject a richer toolbar (without editing HTML file)
(function injectToolbar(){
  if (document.getElementById('toolSelect')) { bindToolbar(); return; }

  const header = document.querySelector('.canvas-toolbar');
  if (!header) { console.warn('[Scene] .canvas-toolbar não encontrado.'); bindToolbar(); return; }
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.gap = '10px';
  wrap.style.flexWrap = 'wrap';
  wrap.style.alignItems = 'flex-end';
  wrap.innerHTML = `
    <div class="field" style="min-width:240px;margin:0;">
      <div class="label">Ferramenta</div>
      <select id="toolSelect" class="input">
        <option value="select">Selecionar/Arrastar</option>
        <option value="ruler">Régua/Medir</option>
        <option value="draw">Desenhar</option>
        <option value="fog">Fog of War (GM)</option>
        <option value="ping">Ping</option>
      </select>
    </div>
    <div class="field" style="min-width:220px;margin:0;">
      <div class="label">Draw</div>
      <select id="drawMode" class="input">
        <option value="pen">Caneta</option>
        <option value="rect">Retângulo</option>
        <option value="circle">Círculo</option>
        <option value="text">Texto</option>
      </select>
    </div>
    <div class="field" style="min-width:200px;margin:0;">
      <div class="label">Grid</div>
      <div style="display:flex;gap:10px;align-items:center;">
        <input id="gridSize" class="input" type="number" min="10" max="200" style="width:110px;" />
        <label style="display:flex;gap:8px;align-items:center;color:var(--muted);font-size:12px;">
          <input id="gridEnabled" type="checkbox" /> Ativo
        </label>
        <label style="display:flex;gap:8px;align-items:center;color:var(--muted);font-size:12px;">
          <input id="snapEnabled" type="checkbox" /> Snap
        </label>
      </div>
    </div>
    <div class="field" style="min-width:220px;margin:0;">
      <div class="label">Snapshots (GM)</div>
      <div style="display:flex;gap:10px;align-items:center;">
        <select id="snapList" class="input"></select>
        <button id="btnMakeSnap" class="btn btn-secondary">Criar</button>
        <button id="btnRestoreSnap" class="btn btn-secondary">Restaurar</button>
      </div>
    </div>
    <div class="field" style="min-width:220px;margin:0;">
      <div class="label">Token (imagem)</div>
      <div style="display:flex;gap:10px;align-items:center;">
        <label class="btn btn-secondary file-btn" style="padding:10px 12px;">
          Upload
          <input id="fileTokenImg" type="file" accept="image/*" />
        </label>
        <button id="btnSetOwnerMe" class="btn btn-secondary">Meus tokens</button>
      </div>
    </div>
  `;
  header.appendChild(wrap);
  bindToolbar();

  document.getElementById('toolSelect').onchange = (e) => tool = e.target.value;
  document.getElementById('drawMode').onchange = (e) => drawMode = e.target.value;

  document.getElementById('gridEnabled').onchange = () => {
    scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };
    scene.data.grid.enabled = document.getElementById('gridEnabled').checked;
    autosaveSoon();
  };
  document.getElementById('snapEnabled').onchange = () => {
    scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };
    scene.data.grid.snap = document.getElementById('snapEnabled').checked;
    autosaveSoon();
  };
  document.getElementById('gridSize').onchange = () => {
    scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };
    const v = Number(document.getElementById('gridSize').value);
    scene.data.grid.size = Math.max(10, Math.min(200, Number.isFinite(v)?v:70));
    autosaveSoon();
  };

  document.getElementById('btnMakeSnap').onclick = async () => {
    if (!isGM()) return toast('Só GM.');
    const label = prompt('Label do snapshot', 'Snapshot');
    if (!label) return;
    try {
      await Api.request(`/api/snapshots/${encodeURIComponent(sceneId)}`, { method:'POST', body:{ label } });
      toast('Snapshot criado.');
      await loadSnapshots();
    } catch(e){ toast(e.message); }
  };

  document.getElementById('btnRestoreSnap').onclick = async () => {
    if (!isGM()) return toast('Só GM.');
    const sid = document.getElementById('snapList').value;
    if (!sid) return;
    if (!confirm('Restaurar snapshot? Isso sobrescreve o cenário atual.')) return;
    try {
      const res = await Api.request(`/api/snapshots/${encodeURIComponent(sceneId)}/restore/${encodeURIComponent(sid)}`, { method:'POST' });
      scene.data = res.data;
      await afterDataLoaded();
      toast('Restaurado.');
      emitSceneRefresh();
      autosaveSoon(true);
    } catch(e){ toast(e.message); }
  };

  document.getElementById('fileTokenImg').onchange = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (!selectedTokenId) { toast('Selecione um token.'); ev.target.value=''; return; }
    try {
      const url = await uploadAsset(file, 'token');
      const t = scene.data.tokens.find(x=>x.id===selectedTokenId);
      if (t) {
        t.img = url;
        await loadTokenImage(t);
        toast('Imagem aplicada.');
        emitSceneSave();
        autosaveSoon(true);
      }
    } catch(e){ toast(e.message); }
    finally { ev.target.value=''; }
  };

  document.getElementById('btnSetOwnerMe').onclick = () => {
    if (!selectedTokenId) return toast('Selecione um token.');
    const t = scene.data.tokens.find(x=>x.id===selectedTokenId);
    if (!t) return;
    toast('Solicitando posse do token...');
    socket.emit('scene:setTokenOwner', { sceneId, tokenId: selectedTokenId });
  };
})();

function getUser(){
  try { return JSON.parse(localStorage.getItem('vtt_user')||'null'); } catch { return null; }
}

function isGM(){
  return String(accessRole || '').toUpperCase() === 'GM';
}

function sceneGrid(){
  const g = scene?.data?.grid || { enabled:true, size:70, snap:true };
  return g;
}

function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

function worldToScreen(p){
  return { x: (p.x - view.x) * view.zoom, y: (p.y - view.y) * view.zoom };
}
function screenToWorld(p){
  return { x: p.x / view.zoom + view.x, y: p.y / view.zoom + view.y };
}

async function loadMap(dataUrlOrUrl) {
  return new Promise((resolve) => {
    if (!dataUrlOrUrl) { mapImg = null; return resolve(); }
    const img = new Image();
    img.onload = () => { mapImg = img; resolve(); };
    img.onerror = () => { mapImg = null; resolve(); };
    img.src = dataUrlOrUrl;
  });
}

async function loadTokenImage(t){
  if (!t?.img) return;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { tokenImages.set(t.id, img); resolve(); };
    img.onerror = () => { tokenImages.delete(t.id); resolve(); };
    img.src = t.img;
  });
}

async function afterDataLoaded(){
  scene.data.tokens = Array.isArray(scene.data.tokens) ? scene.data.tokens : [];
  scene.data.drawings = Array.isArray(scene.data.drawings) ? scene.data.drawings : [];
  scene.data.effects = Array.isArray(scene.data.effects) ? scene.data.effects : [];
  scene.data.fog = scene.data.fog || { enabled:true, mask:null }; // mask as dataURL alpha
  scene.data.grid = scene.data.grid || { enabled:true, size:70, snap:true };

  // bind grid UI
  document.getElementById('gridEnabled').checked = !!scene.data.grid.enabled;
  document.getElementById('snapEnabled').checked = !!scene.data.grid.snap;
  document.getElementById('gridSize').value = scene.data.grid.size || 70;

  // load images
  await loadMap(scene.data.map);
  for (const t of scene.data.tokens) await loadTokenImage(t);

  // apply GM-only UI
  document.getElementById('btnMakeSnap').disabled = !isGM();
  document.getElementById('btnRestoreSnap').disabled = !isGM();
}

function drawGrid(){
  const g = sceneGrid();
  if (!g.enabled) return;

  const size = g.size || 70;
  // compute visible bounds in world coords
  const topLeft = screenToWorld({x:0,y:0});
  const bottomRight = screenToWorld({x:canvas.width,y:canvas.height});

  const startX = Math.floor(topLeft.x/size)*size;
  const endX = Math.ceil(bottomRight.x/size)*size;
  const startY = Math.floor(topLeft.y/size)*size;
  const endY = Math.ceil(bottomRight.y/size)*size;

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;

  for (let x=startX; x<=endX; x+=size){
    const a = worldToScreen({x, y:startY});
    const b = worldToScreen({x, y:endY});
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let y=startY; y<=endY; y+=size){
    const a = worldToScreen({x:startX, y});
    const b = worldToScreen({x:endX, y});
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
}

function drawMap(){
  if (mapImg) {
    // draw map anchored at (0,0) world, scaled to its pixel size (world units = px)
    const a = worldToScreen({x:0,y:0});
    ctx.drawImage(mapImg, a.x, a.y, mapImg.width*view.zoom, mapImg.height*view.zoom);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function drawTokens(){
  for (const t of scene.data.tokens) {
    const r = t.r || 22;
    const p = worldToScreen({x:t.x, y:t.y});
    const sr = r * view.zoom;

    ctx.save();
    // selection ring
    if (t.id === selectedTokenId) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, sr+6, 0, Math.PI*2);
      ctx.strokeStyle = 'rgba(78,161,255,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // circle background
    ctx.beginPath();
    ctx.arc(p.x, p.y, sr, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(78,161,255,0.28)';
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();

    const img = tokenImages.get(t.id);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, sr, 0, Math.PI*2);
      ctx.clip();
      ctx.drawImage(img, p.x - sr, p.y - sr, sr*2, sr*2);
      ctx.restore();
    }

    // hp bar (optional)
    if (t.hp && typeof t.hp.current === 'number' && typeof t.hp.max === 'number') {
      const w = sr*2;
      const h = 6;
      const x = p.x - sr;
      const y = p.y + sr + 8;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x, y, w, h);
      const pct = t.hp.max > 0 ? clamp(t.hp.current/t.hp.max, 0, 1) : 0;
      ctx.fillStyle = 'rgba(78,161,255,0.85)';
      ctx.fillRect(x, y, w*pct, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.20)';
      ctx.strokeRect(x, y, w, h);
    }

    // label
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `bold ${Math.max(10, 12*view.zoom)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((t.name || 'Token').slice(0, 12), p.x, p.y);

    // owner hint
    if (t.owner_user_id) {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = `600 ${Math.max(9, 10*view.zoom)}px Inter, system-ui, sans-serif`;
      ctx.fillText(t.owner_user_id === getUser()?.id ? 'YOU' : 'OWN', p.x, p.y + sr + 20);
    }

    ctx.restore();
  }
}

function drawDrawings(){
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  for (const d of scene.data.drawings) {
    if (d.type === 'pen') {
      ctx.beginPath();
      const pts = d.points || [];
      pts.forEach((pt, idx) => {
        const p = worldToScreen(pt);
        if (idx === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    } else if (d.type === 'rect') {
      const a = worldToScreen(d.a); const b = worldToScreen(d.b);
      ctx.strokeRect(a.x, a.y, b.x-a.x, b.y-a.y);
    } else if (d.type === 'circle') {
      const a = worldToScreen(d.a); const b = worldToScreen(d.b);
      const rx = (b.x-a.x)/2, ry=(b.y-a.y)/2;
      const cx = a.x+rx, cy=a.y+ry;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI*2);
      ctx.stroke();
    } else if (d.type === 'text') {
      const p = worldToScreen(d.p);
      ctx.font = `700 ${Math.max(12, 14*view.zoom)}px Inter, system-ui, sans-serif`;
      ctx.fillText(d.text || '', p.x, p.y);
    }
  }
  ctx.restore();
}

function drawFog(){
  const fog = scene.data.fog;
  if (!fog?.enabled) return;
  if (!fog.mask) return;

  // Mask is an alpha map where black=covered? We'll implement as: draw a semi-transparent black rect then cut out revealed parts via destination-out
  const img = new Image();
  img.src = fog.mask;
  // we can't wait for load each frame; cache once
}

let fogImgCache = null;
async function loadFogMask(){
  const fog = scene?.data?.fog;
  if (!fog?.mask) { fogImgCache = null; return; }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { fogImgCache = img; resolve(); };
    img.onerror = () => { fogImgCache = null; resolve(); };
    img.src = fog.mask;
  });
}

function renderFogLayer(){
  const fog = scene.data.fog;
  if (!fog?.enabled) return;

  // cover everything
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0,0,canvas.width,canvas.height);

  // reveal with mask (mask is white where revealed)
  if (fogImgCache) {
    ctx.globalCompositeOperation = 'destination-out';
    // draw mask in world coordinates anchored at 0,0 matching map size
    const p = worldToScreen({x:0,y:0});
    ctx.drawImage(fogImgCache, p.x, p.y, fogImgCache.width*view.zoom, fogImgCache.height*view.zoom);
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}

function drawMeasure(){
  if (!isMeasuring || !measureStart || !measureEnd) return;
  const a = worldToScreen(measureStart);
  const b = worldToScreen(measureEnd);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();

  const dx = measureEnd.x - measureStart.x;
  const dy = measureEnd.y - measureStart.y;
  const dist = Math.sqrt(dx*dx + dy*dy);

  const g = sceneGrid();
  const units = g.enabled ? (dist / (g.size || 70)) : dist;
  const label = g.enabled ? `${units.toFixed(2)} squares` : `${dist.toFixed(0)} px`;

  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect((a.x+b.x)/2 - 55, (a.y+b.y)/2 - 14, 110, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = '700 12px Inter, system-ui, sans-serif';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(label, (a.x+b.x)/2, (a.y+b.y)/2 - 3);

  ctx.restore();
}

let pings = [];
function drawPings(){
  const now = performance.now();
  pings = pings.filter(p => now - p.t < 1200);
  for (const p of pings) {
    const age = (now - p.t) / 1200;
    const radius = (20 + age*80) * view.zoom;
    const pos = worldToScreen(p);
    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, 0, Math.PI*2);
    ctx.strokeStyle = `rgba(78,161,255,${(1-age)*0.85})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
}

function getTokenAtWorld(x, y) {
  for (let i = scene.data.tokens.length - 1; i >= 0; i--) {
    const t = scene.data.tokens[i];
    const r = t.r || 22;
    const dx = x - t.x, dy = y - t.y;
    if (Math.sqrt(dx*dx + dy*dy) <= r) return t;
  }
  return null;
}

function pointerPos(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const y = (ev.clientY - rect.top) * (canvas.height / rect.height);
  return { x, y };
}

function snapWorld(p){
  const g = sceneGrid();
  if (!g.enabled || !g.snap) return p;
  const size = g.size || 70;
  return { x: Math.round(p.x/size)*size, y: Math.round(p.y/size)*size };
}

// Mouse wheel zoom
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const delta = -ev.deltaY;
  const factor = delta > 0 ? 1.08 : 0.92;

  const sp = pointerPos(ev);
  const before = screenToWorld(sp);
  view.zoom = clamp(view.zoom * factor, 0.2, 3);
  const after = screenToWorld(sp);
  view.x += (before.x - after.x);
  view.y += (before.y - after.y);
}, { passive:false });

// Space+drag pan
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') canvas.style.cursor = 'grab';
  // shortcuts
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); ui.btnSave.click(); }
  if (e.key === 'Delete' && selectedTokenId) {
    // GM can delete any; player only own
    const t = scene.data.tokens.find(x=>x.id===selectedTokenId);
    if (!t) return;
    if (!canEditToken(t)) return toast('Sem permissão.');
    scene.data.tokens = scene.data.tokens.filter(x=>x.id!==selectedTokenId);
    selectedTokenId = null;
    emitSceneSave();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') canvas.style.cursor = 'default';
});

canvas.addEventListener('pointerdown', (ev) => {
  const sp = pointerPos(ev);
  const wp = screenToWorld(sp);
  mouse = wp;

  if (ev.pressure === 0) return;

  if (ev.code === 'Space' || ev.buttons === 4 || ev.shiftKey && ev.button === 1) {
    isPanning = true;
    panStart = { x: ev.clientX, y: ev.clientY, vx: view.x, vy: view.y };
    canvas.setPointerCapture(ev.pointerId);
    return;
  }

  if (tool === 'ping') {
    pings.push({ x: wp.x, y: wp.y, t: performance.now() });
    socket.emit('scene:ping', { sceneId, x: wp.x, y: wp.y });
    return;
  }

  if (tool === 'ruler') {
    isMeasuring = true;
    measureStart = wp;
    measureEnd = wp;
    return;
  }

  if (tool === 'fog') {
    if (!isGM()) return toast('Fog só GM.');
    startFogStroke(wp);
    canvas.setPointerCapture(ev.pointerId);
    return;
  }

  if (tool === 'draw') {
    if (!isGM()) return toast('Desenho só GM (MVP).');
    startDrawing(wp);
    canvas.setPointerCapture(ev.pointerId);
    return;
  }

  // select
  const t = getTokenAtWorld(wp.x, wp.y);
  if (t) {
    selectedTokenId = t.id;
    if (!canMoveToken(t)) return; // still selectable
    draggingTokenId = t.id;
    dragOffsetWorld = { x: wp.x - t.x, y: wp.y - t.y };
    canvas.setPointerCapture(ev.pointerId);
  } else {
    selectedTokenId = null;
  }
});

canvas.addEventListener('pointermove', (ev) => {
  const sp = pointerPos(ev);
  const wp = screenToWorld(sp);
  mouse = wp;

  if (isPanning) {
    const dx = (ev.clientX - panStart.x) / view.zoom;
    const dy = (ev.clientY - panStart.y) / view.zoom;
    view.x = panStart.vx - dx;
    view.y = panStart.vy - dy;
    return;
  }

  if (tool === 'ruler' && isMeasuring) {
    measureEnd = wp;
    return;
  }

  if (tool === 'fog' && drawingActive) {
    extendFogStroke(wp);
    return;
  }

  if (tool === 'draw' && drawingActive) {
    extendDrawing(wp);
    return;
  }

  if (!draggingTokenId) return;
  const t = scene.data.tokens.find(z => z.id === draggingTokenId);
  if (!t) return;

  if (!canMoveToken(t)) return;

  let nx = wp.x - dragOffsetWorld.x;
  let ny = wp.y - dragOffsetWorld.y;

  // snap
  const snapped = snapWorld({x:nx, y:ny});
  nx = snapped.x; ny = snapped.y;

  t.x = nx;
  t.y = ny;
  emitTokenMovedThrottled(t.id, t.x, t.y);
});

canvas.addEventListener('pointerup', (ev) => {
  if (isPanning) { isPanning = false; return; }

  if (tool === 'ruler') { isMeasuring = false; measureStart = null; measureEnd = null; return; }

  if (tool === 'fog' && drawingActive) { finishFogStroke(); return; }
  if (tool === 'draw' && drawingActive) { finishDrawing(); return; }

  if (!draggingTokenId) {
    // click rename
    const sp = pointerPos(ev);
    const wp = screenToWorld(sp);
    const t = getTokenAtWorld(wp.x, wp.y);
    if (t && t.id === selectedTokenId) {
      const name = prompt('Nome do token', t.name || 'Token');
      if (name !== null) {
        if (!canEditToken(t)) return toast('Sem permissão.');
        t.name = name;
        emitSceneSave();
      }
    }
    return;
  }
  draggingTokenId = null;
});

ui.btnAddToken.onclick = () => {
  if (accessRole && !isGM()) return toast('Adicionar token só GM.');
  const id = crypto.randomUUID?.() || String(Date.now());
  const user = getUser();
  scene.data.tokens.push({
    id,
    name: 'Token',
    x: rand(80, 620),
    y: rand(80, 420),
    r: 22,
    owner_user_id: user?.id || null,
    hp: { current: 10, max: 10 }
  });
  selectedTokenId = id;
  toast('Token adicionado.');
  emitSceneSave();
};

ui.btnSave.onclick = async () => {
  try {
    await Api.request('/api/scenes/' + encodeURIComponent(sceneId), { method: 'PUT', body: { name: sceneName.value, data: scene.data } });
    scene.name = sceneName.value;
    sceneTitle.textContent = scene.name;
    toast('Salvo!');
  } catch (e) { toast(e.message); }
};

sceneName.addEventListener('input', () => sceneTitle.textContent = sceneName.value || 'Cenário');

ui.fileMap.onchange = async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  if (!isGM()) { toast('Mapa só GM.'); ev.target.value=''; return; }
  try {
    const url = await uploadAsset(file, 'map');
    scene.data.map = url;
    await loadMap(scene.data.map);
    toast('Mapa atualizado.');
    emitSceneSave();
  } catch(e){ toast(e.message); }
  finally { ev.target.value=''; }
};

async function uploadAsset(file, kind){
  const campId = scene?.campaign_id || scene?.campaignId || null;
  const qs = campId ? `?campaignId=${encodeURIComponent(campId)}&kind=${encodeURIComponent(kind)}` : `?kind=${encodeURIComponent(kind)}`;
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/assets/upload'+qs, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + Api.getToken() },
    body: fd
  });
  const data = await res.json().catch(()=> ({}));
  if (!res.ok) throw new Error(data?.error || 'Falha upload');
  return data.url;
}

// Fog mask painting using offscreen canvas same size as map (or a default 1400x900)
let fogCanvas = document.createElement('canvas');
let fogCtx = fogCanvas.getContext('2d');

function ensureFogCanvas(){
  const w = mapImg ? mapImg.width : 1400;
  const h = mapImg ? mapImg.height : 900;
  if (fogCanvas.width !== w || fogCanvas.height !== h) {
    fogCanvas.width = w; fogCanvas.height = h;
    fogCtx.clearRect(0,0,w,h);
  }
}

async function loadFogFromData(){
  ensureFogCanvas();
  if (scene.data.fog?.mask) {
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { fogCtx.clearRect(0,0,fogCanvas.width,fogCanvas.height); fogCtx.drawImage(img,0,0); resolve(); };
      img.onerror = resolve;
      img.src = scene.data.fog.mask;
    });
  } else {
    fogCtx.clearRect(0,0,fogCanvas.width,fogCanvas.height);
  }
  scene.data.fog = scene.data.fog || { enabled:true, mask:null };
  scene.data.fog.mask = fogCanvas.toDataURL('image/png');
  await loadFogMask();
}

function worldToFog(p){
  // fog canvas is in map pixels, same coordinate system as world anchored at 0,0
  return { x: p.x, y: p.y };
}

function startFogStroke(wp){
  ensureFogCanvas();
  drawingActive = true;
  // reveal brush: draw filled circles (white) on fog mask; later we use destination-out, so mask is drawn as alpha
  fogCtx.fillStyle = 'rgba(255,255,255,1)';
  const fp = worldToFog(wp);
  fogCtx.beginPath();
  fogCtx.arc(fp.x, fp.y, 40, 0, Math.PI*2);
  fogCtx.fill();
  scheduleFogCommit();
}
function extendFogStroke(wp){
  const fp = worldToFog(wp);
  fogCtx.beginPath();
  fogCtx.arc(fp.x, fp.y, 40, 0, Math.PI*2);
  fogCtx.fill();
  scheduleFogCommit();
}
function finishFogStroke(){
  drawingActive = false;
  commitFog();
}

let fogCommitTimer;
function scheduleFogCommit(){
  clearTimeout(fogCommitTimer);
  fogCommitTimer = setTimeout(commitFog, 250);
}
async function commitFog(){
  scene.data.fog.mask = fogCanvas.toDataURL('image/png');
  await loadFogMask();
  emitSceneSave(); // GM-only on server
}

// Drawing tools
function startDrawing(wp){
  drawingActive = true;
  if (drawMode === 'pen') {
    currentStroke = { type:'pen', points:[wp] };
  } else if (drawMode === 'rect') {
    currentStroke = { type:'rect', a: wp, b: wp };
  } else if (drawMode === 'circle') {
    currentStroke = { type:'circle', a: wp, b: wp };
  } else if (drawMode === 'text') {
    const text = prompt('Texto', 'Nota');
    if (text) {
      scene.data.drawings.push({ type:'text', p: wp, text });
      emitSceneSave();
    }
    drawingActive = false;
    currentStroke = null;
    return;
  }
  scene.data.drawings.push(currentStroke);
}
function extendDrawing(wp){
  if (!currentStroke) return;
  if (currentStroke.type === 'pen') currentStroke.points.push(wp);
  else currentStroke.b = wp;
}
function finishDrawing(){
  drawingActive = false;
  currentStroke = null;
  emitSceneSave();
}

// Undo/Redo (client-only) for GM
let undoStack = [];
let redoStack = [];
function pushUndo(){
  if (!isGM()) return;
  undoStack.push(JSON.stringify(scene.data));
  if (undoStack.length > 50) undoStack.shift();
  redoStack = [];
}
function undo(){
  if (!isGM()) return toast('Undo só GM.');
  if (undoStack.length === 0) return;
  redoStack.push(JSON.stringify(scene.data));
  const prev = undoStack.pop();
  scene.data = JSON.parse(prev);
  afterDataLoaded().then(()=> { emitSceneRefresh(); autosaveSoon(true); });
}
function autosaveSoon(force=false){
  pushUndo();
  if (force) emitSceneSave();
}

// Draw loop
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // map
  drawMap();

  // grid
  drawGrid();

  // drawings
  drawDrawings();

  // tokens
  drawTokens();

  // fog overlay
  renderFogLayer();

  // measure
  drawMeasure();

  // pings
  drawPings();

  requestAnimationFrame(draw);
}

/** Permissions */
function canMoveToken(t){
  if (!accessRole) return true; // personal scene
  if (isGM()) return true;
  // player: only own (or unowned)
  const me = getUser()?.id;
  return !t.owner_user_id || t.owner_user_id === me;
}
function canEditToken(t){
  // rename/delete/edit details
  if (!accessRole) return true;
  if (isGM()) return true;
  const me = getUser()?.id;
  return t.owner_user_id === me;
}

/** Socket.IO */
const socket = io({ auth: { token: Api.getToken() } });

socket.on('connect', () => {
  rtStatus.textContent = 'online';
  socket.emit('scene:join', { sceneId });
});
socket.on('disconnect', () => { rtStatus.textContent = 'offline'; });

socket.on('scene:tokenMoved', ({ tokenId, x, y }) => {
  const t = scene?.data?.tokens?.find(z => z.id === tokenId);
  if (!t) return;
  t.x = x; t.y = y;
});

socket.on('scene:refresh', async ({ data }) => {
  if (!scene) return;
  scene.data = data || scene.data;
  await afterDataLoaded();
  await loadFogFromData();
  toast('Atualizado.');
});

socket.on('scene:ping', ({ x, y }) => {
  pings.push({ x, y, t: performance.now() });
});

let lastMoveEmit = 0;
function emitTokenMovedThrottled(tokenId, x, y) {
  const now = performance.now();
  if (now - lastMoveEmit < 35) return;
  lastMoveEmit = now;
  socket.emit('scene:tokenMoved', { sceneId, tokenId, x, y });
}
function emitSceneSave() {
  socket.emit('scene:save', { sceneId, data: scene.data });
}
function emitSceneRefresh() {
  socket.emit('scene:save', { sceneId, data: scene.data });
}

// Snapshots list
async function loadSnapshots(){
  const list = document.getElementById('snapList');
  list.innerHTML = '';
  try{
    const snaps = await Api.request(`/api/snapshots/${encodeURIComponent(sceneId)}`);
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = '(selecione)';
    list.appendChild(opt0);
    for (const s of snaps){
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = `${s.label} • ${new Date(s.created_at).toLocaleString()}`;
      list.appendChild(opt);
    }
  } catch(e){
    // ignore
  }
}

async function load() {
  if (!sceneId) { toast('URL sem id='); return; }
  try {
    const res = await Api.request('/api/scenes/' + encodeURIComponent(sceneId));
    accessRole = res.access_role;
    scene = { id: res.id, name: res.name, data: res.data, campaign_id: res.campaign_id };
    sceneTitle.textContent = scene.name;
    sceneName.value = scene.name;

    await afterDataLoaded();
    await loadFogFromData();
    await loadSnapshots();
    draw();
  } catch (e) { toast(e.message); }
}

load();
