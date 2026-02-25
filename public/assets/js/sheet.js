const id = qs('id');
const title = document.getElementById('title');

const sheetName = document.getElementById('sheetName');
const system = document.getElementById('system');
const playerName = document.getElementById('playerName');
const characterName = document.getElementById('characterName');

const invList = document.getElementById('invList');
const invEmpty = document.getElementById('invEmpty');

let sheet = null;

function getNumber(el, fallback=0) {
  const v = Number(el.value);
  return Number.isFinite(v) ? v : fallback;
}

function readForm() {
  const data = sheet?.data || {};
  data.system = system.value || 'Custom';
  data.playerName = playerName.value || '';
  data.characterName = characterName.value || '';
  data.notes = document.getElementById('notes').value || '';

  data.attrs = data.attrs || {};
  data.attrs.FOR = getNumber(document.getElementById('attr_FOR'), 10);
  data.attrs.DES = getNumber(document.getElementById('attr_DES'), 10);
  data.attrs.CON = getNumber(document.getElementById('attr_CON'), 10);
  data.attrs.INT = getNumber(document.getElementById('attr_INT'), 10);
  data.attrs.SAB = getNumber(document.getElementById('attr_SAB'), 10);
  data.attrs.CAR = getNumber(document.getElementById('attr_CAR'), 10);

  data.hp = data.hp || {};
  data.hp.current = getNumber(document.getElementById('hp_current'), 10);
  data.hp.max = getNumber(document.getElementById('hp_max'), 10);

  data.inventory = Array.isArray(data.inventory) ? data.inventory : [];
  return { name: (sheetName.value || 'Ficha').trim(), data };
}

function fillForm() {
  sheetName.value = sheet?.name || '';
  system.value = sheet?.data?.system || 'Custom';
  playerName.value = sheet?.data?.playerName || '';
  characterName.value = sheet?.data?.characterName || '';
  document.getElementById('notes').value = sheet?.data?.notes || '';

  const a = sheet?.data?.attrs || {};
  document.getElementById('attr_FOR').value = a.FOR ?? 10;
  document.getElementById('attr_DES').value = a.DES ?? 10;
  document.getElementById('attr_CON').value = a.CON ?? 10;
  document.getElementById('attr_INT').value = a.INT ?? 10;
  document.getElementById('attr_SAB').value = a.SAB ?? 10;
  document.getElementById('attr_CAR').value = a.CAR ?? 10;

  const hp = sheet?.data?.hp || {};
  document.getElementById('hp_current').value = hp.current ?? 10;
  document.getElementById('hp_max').value = hp.max ?? 10;

  renderInventory();
}

function renderInventory() {
  const inv = Array.isArray(sheet?.data?.inventory) ? sheet.data.inventory : [];
  invList.innerHTML = '';
  invEmpty.classList.toggle('hidden', inv.length > 0);

  inv.forEach((it, idx) => {
    const row = document.createElement('div');
    row.className = 'list-item';
    row.innerHTML = `
      <div class="list-item-main">
        <div class="list-title">${escapeHtml(it.name || 'Item')}</div>
        <div class="list-subtitle">Qtd: ${escapeHtml(it.qty ?? 1)} • ${escapeHtml(it.note || '')}</div>
      </div>
      <div class="list-item-actions">
        <button class="btn btn-secondary" data-edit="${idx}">Editar</button>
        <button class="btn btn-danger" data-del="${idx}">Remover</button>
      </div>
    `;
    row.querySelector('[data-del]').onclick = () => {
      sheet.data.inventory.splice(idx, 1);
      renderInventory();
    };
    row.querySelector('[data-edit]').onclick = () => {
      const name = prompt('Nome do item', it.name || '');
      if (name === null) return;
      const qty = Number(prompt('Quantidade', String(it.qty ?? 1)) || '1');
      const note = prompt('Nota', it.note || '') ?? it.note;
      it.name = name;
      it.qty = Number.isFinite(qty) ? qty : 1;
      it.note = note || '';
      renderInventory();
    };
    invList.appendChild(row);
  });
}

document.getElementById('btnAddItem').onclick = () => {
  sheet.data.inventory = Array.isArray(sheet.data.inventory) ? sheet.data.inventory : [];
  sheet.data.inventory.push({ name: 'Item', qty: 1, note: '' });
  renderInventory();
};

document.getElementById('btnSave').onclick = async () => {
  try {
    const payload = readForm();
    await Api.request('/api/sheets/' + encodeURIComponent(id), { method: 'PUT', body: payload });
    sheet.name = payload.name;
    sheet.data = payload.data;
    title.textContent = payload.name;
    toast('Salvo!');
  } catch (e) { toast(e.message); }
};

document.getElementById('btnExport').onclick = () => {
  if (!sheet) return;
  const payload = { name: sheetName.value, data: readForm().data };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (sheetName.value || 'ficha') + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

document.getElementById('fileImport').onchange = async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    sheetName.value = parsed.name || sheetName.value;
    sheet.data = parsed.data || sheet.data;
    fillForm();
    toast('Importado (não salvo ainda).');
  } catch (e) {
    toast('JSON inválido.');
  } finally {
    ev.target.value = '';
  }
};

async function load() {
  if (!id) { title.textContent = 'Sem ID'; toast('URL sem id='); return; }
  try {
    const res = await Api.request('/api/sheets/' + encodeURIComponent(id));
    sheet = { id: res.id, name: res.name, data: res.data };
    title.textContent = res.name;
    fillForm();
  } catch (e) {
    title.textContent = 'Erro';
    toast(e.message);
  }
}

load();
