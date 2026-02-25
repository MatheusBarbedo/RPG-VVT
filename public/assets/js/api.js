const Api = (() => {
  const base = '';

  function getToken() {
    return localStorage.getItem('vtt_token');
  }
  function setToken(token) {
    localStorage.setItem('vtt_token', token);
  }
  function clearToken() {
    localStorage.removeItem('vtt_token');
  }

  async function request(path, { method='GET', body=null, auth=true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = getToken();
      if (token) headers['Authorization'] = 'Bearer ' + token;
    }

    const res = await fetch(base + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error || `Erro HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }

  return { getToken, setToken, clearToken, request };
})();
