// 14Salud37 — acceso a Google (Drive + Calendar). Independiente de otras apps:
// usa su propio ID de cliente y sus propias claves (prefijo s37_).
'use strict';

const G = (() => {
  const SCOPES = 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/calendar';
  const DRV = 'https://www.googleapis.com/drive/v3';
  const UPL = 'https://www.googleapis.com/upload/drive/v3';
  const CAL = 'https://www.googleapis.com/calendar/v3';
  const TZ = 'America/Argentina/Buenos_Aires';
  const DATA_NAME = '14salud37-datos.json';

  let tok = null, exp = 0, client = null, pend = null;
  try { const s = JSON.parse(localStorage.getItem('s37_tok') || 'null'); if (s) { tok = s.t; exp = s.e; } } catch (e) {}

  function saveTok() { try { localStorage.setItem('s37_tok', JSON.stringify(tok ? { t: tok, e: exp } : null)); } catch (e) {} }
  function cid() { return (window.S37_CONFIG && S37_CONFIG.CLIENT_ID) || localStorage.getItem('s37_cid') || ''; }
  function ready() { return !!(window.google && google.accounts && google.accounts.oauth2); }
  function valid() { return !!tok && Date.now() < exp; }

  function init() {
    if (!ready() || !cid()) return false;
    client = google.accounts.oauth2.initTokenClient({
      client_id: cid(),
      scope: SCOPES,
      callback: (r) => {
        const p = pend; pend = null;
        if (r.error) { p && p.rej(new Error(r.error_description || r.error)); return; }
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES.split(' '))) {
          p && p.rej(new Error('FALTAN_PERMISOS')); return;
        }
        tok = r.access_token; exp = Date.now() + (Number(r.expires_in || 3600) - 120) * 1000; saveTok();
        p && p.res();
      },
      error_callback: (e) => { const p = pend; pend = null; p && p.rej(new Error(e && e.type === 'popup_closed' ? 'CERRADO' : (e && e.message) || 'POPUP')); }
    });
    return true;
  }

  function login(prompt = '') {
    return new Promise((res, rej) => {
      if (!client && !init()) return rej(new Error('SIN_GOOGLE'));
      pend = { res, rej };
      client.requestAccessToken({ prompt });
    });
  }

  // Entrar yendo a Google y volviendo (anda mejor en el iPhone con la app agregada a inicio).
  // Requiere que la dirección de la app esté en "URIs de redireccionamiento autorizados" del cliente.
  function loginRedirect(hint) {
    const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('s37_oauth_state', state);
    const p = new URLSearchParams({ client_id: cid(), redirect_uri: location.origin + location.pathname, response_type: 'token',
      scope: SCOPES, include_granted_scopes: 'true', state });
    if (hint) p.set('login_hint', hint);
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + p.toString();
  }
  function handleRedirect() {
    const h0 = location.hash;
    if (!/access_token=|error=/.test(h0)) return null;
    const h = new URLSearchParams(h0.slice(1));
    history.replaceState(null, '', location.pathname + location.search);
    const ok = h.get('state') && h.get('state') === localStorage.getItem('s37_oauth_state');
    localStorage.removeItem('s37_oauth_state');
    if (!ok) return 'estado inválido';
    if (h.get('error')) return h.get('error');
    const sc = (h.get('scope') || '').split(' ');
    if (!SCOPES.split(' ').every(x => sc.includes(x))) return 'FALTAN_PERMISOS';
    tok = h.get('access_token'); exp = Date.now() + (Number(h.get('expires_in') || 3600) - 120) * 1000; saveTok();
    return 'ok';
  }

  function logout() {
    if (tok && ready()) try { google.accounts.oauth2.revoke(tok, () => {}); } catch (e) {}
    tok = null; exp = 0; saveTok();
  }

  async function api(url, opt = {}) {
    if (!valid()) throw new Error('AUTH');
    const headers = Object.assign({ Authorization: 'Bearer ' + tok }, opt.headers || {});
    let r;
    try { r = await fetch(url, Object.assign({}, opt, { headers })); }
    catch (e) { throw new Error('OFFLINE'); }
    if (r.status === 401) { tok = null; saveTok(); throw new Error('AUTH'); }
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      const err = new Error('HTTP ' + r.status + ': ' + t.slice(0, 300)); err.status = r.status; throw err;
    }
    if (opt.raw) return r;
    if (r.status === 204) return null;
    const ct = r.headers.get('content-type') || '';
    return ct.includes('json') ? r.json() : r.text();
  }
  const q = encodeURIComponent;
  const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  function multipart(meta, blob) {
    const fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    fd.append('file', blob);
    return fd;
  }

  const Drive = {
    me: () => api(DRV + '/about?fields=user(emailAddress,displayName)').then(r => r.user),
    findData: async () => {
      const r = await api(DRV + '/files?q=' + q(`name='${DATA_NAME}' and trashed=false`) +
        '&orderBy=modifiedTime desc&fields=files(id,name,parents,modifiedTime,owners(emailAddress))');
      return r.files || [];
    },
    folder: (name, parent) => api(DRV + '/files?fields=id', json('POST', {
      name, mimeType: 'application/vnd.google-apps.folder', parents: parent ? [parent] : undefined
    })),
    createJSON: (obj, parent) => api(UPL + '/files?uploadType=multipart&fields=id', {
      method: 'POST', body: multipart({ name: DATA_NAME, mimeType: 'application/json', parents: [parent] },
        new Blob([JSON.stringify(obj)], { type: 'application/json' }))
    }),
    readJSON: async (id) => {
      const r = await api(DRV + '/files/' + id + '?alt=media', { raw: true, cache: 'no-store' });
      return JSON.parse(await r.text());
    },
    writeJSON: (id, obj) => api(UPL + '/files/' + id + '?uploadType=media&fields=id', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj)
    }),
    upload: (blob, name, mime, parent) => api(UPL + '/files?uploadType=multipart&fields=id,webViewLink,mimeType', {
      method: 'POST', body: multipart({ name, mimeType: mime, parents: [parent] }, blob)
    }),
    blob: async (id) => (await api(DRV + '/files/' + id + '?alt=media', { raw: true })).blob(),
    trash: (id) => api(DRV + '/files/' + id, json('PATCH', { trashed: true })),
    share: (id, email) => api(DRV + '/files/' + id + '/permissions?sendNotificationEmail=true&fields=id',
      json('POST', { role: 'writer', type: 'user', emailAddress: email })),
    link: (id) => 'https://drive.google.com/file/d/' + id + '/view'
  };

  const REMINDERS = [{ method: 'popup', minutes: 2880 }, { method: 'popup', minutes: 720 }];
  const Cal = {
    TZ,
    create: (summary) => api(CAL + '/calendars', json('POST', { summary, timeZone: TZ })),
    // Avisos por defecto del calendario para ESTE usuario (2 días y 12 h antes)
    setDefaults: (id) => api(CAL + '/users/me/calendarList/' + q(id), json('PATCH', { defaultReminders: REMINDERS })),
    subscribe: async (id) => {
      try { await api(CAL + '/users/me/calendarList', json('POST', { id, defaultReminders: REMINDERS })); }
      catch (e) { if (e.status !== 409) throw e; }
      await Cal.setDefaults(id);
    },
    share: (id, email) => api(CAL + '/calendars/' + q(id) + '/acl?sendNotifications=true',
      json('POST', { role: 'writer', scope: { type: 'user', value: email } })),
    // Evento con id fijo: si ya existe se actualiza (evita duplicados entre los dos celulares)
    put: async (calId, ev) => {
      ev = Object.assign({ status: 'confirmed', reminders: { useDefault: true } }, ev);
      try { return await api(CAL + '/calendars/' + q(calId) + '/events', json('POST', ev)); }
      catch (e) {
        if (e.status !== 409) throw e;
        return api(CAL + '/calendars/' + q(calId) + '/events/' + ev.id, json('PUT', ev));
      }
    },
    del: async (calId, evId) => {
      try { await api(CAL + '/calendars/' + q(calId) + '/events/' + evId, { method: 'DELETE' }); }
      catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    }
  };

  return { init, login, loginRedirect, handleRedirect, logout, valid, ready, cid, Drive, Cal };
})();
