const aiApi = (() => {
  async function send(path, owner, signal, body) {
    const options = { headers: { 'X-Workspace-Account': owner }, cache: 'no-store', signal };
    if (body) {
      const csrf = await fetch('/api/v1/auth/csrf', { cache: 'no-store', signal });
      if (!csrf.ok) throw new Error('Chưa thể xác minh phiên đăng nhập. Hãy thử lại.');
      options.method = 'POST';
      options.headers['X-CSRF-Token'] = (await csrf.json()).csrfToken;
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const response = await fetch('/api/v1/ai/' + path, options);
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401 || data.error?.code === 'ACCOUNT_CHANGED') void refreshWorkspaceAccountSession();
      throw new Error(data.error?.message || 'Chưa thể lấy gợi ý. Hãy thử lại.');
    }
    return data;
  }
  return {
    usage: (owner, signal) => send('usage', owner, signal),
    rewrite: (owner, signal, payload) => send('rewrite', owner, signal, payload),
    skills: (owner, signal, payload) => send('skills', owner, signal, payload),
    translate: (owner, signal, payload) => send('translate', owner, signal, payload),
  };
})();
