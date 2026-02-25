const Sidebar = (() => {
  function getUser(){
    try { return JSON.parse(localStorage.getItem('vtt_user')||'null'); } catch { return null; }
  }
  function getCampaign(){
    try { return JSON.parse(localStorage.getItem('vtt_campaign')||'null'); } catch { return null; }
  }

  function item(href, label, key, activeKey){
    const cls = key === activeKey ? 'active' : '';
    return `<a class="${cls}" href="${href}">${label}</a>`;
  }

  function render(el, { active, campaignId } = {}){
    const user = getUser();
    const camp = getCampaign();
    const cid = campaignId || camp?.id || '';
    const campName = camp?.name || '—';
    const role = camp?.role || '—';

    el.innerHTML = `
      <div class="sidebar-brand">
        <div class="sidebar-logo">V</div>
        <div>
          <div class="sidebar-title">RPG VTT</div>
          <div class="sidebar-sub">White + Blue</div>
        </div>
      </div>

      <nav class="nav">
        ${item('/', '🏠 Lobby', 'home', active)}
        ${item(cid ? `/table.html?id=${encodeURIComponent(cid)}` : '/table.html', '🧩 Mesa', 'table', active)}
        ${item(cid ? `/campaign.html?id=${encodeURIComponent(cid)}` : '/campaign.html', '🏰 Campanha', 'campaign', active)}
      </nav>

      <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);color:var(--muted);font-size:12px;">
        Usuário: <b>${user?.username || '—'}</b><br/>
        Campanha: <b>${campName}</b><br/>
        Role: <b>${role}</b>
      </div>
    `;
  }

  return { render };
})();
