// 14Salud37 — interfaz
'use strict';

const VERSION = '1.2';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const C = Core;
const fmtN = n => String(Math.round(n * 10) / 10).replace('.', ',');

// ---------- estado ----------
let D = load();
let ME = localStorage.getItem('s37_me') || '';
const st = { tab: 'inicio', sub: null, pasados: false, agenda: 'cal', mes: null, dia: null, docTipo: '', status: '', statusMsg: '' };

function load() {
  let d; try { d = JSON.parse(localStorage.getItem('s37_data')); } catch (e) {}
  d = d || C.empty();
  for (const c of C.COLS) d[c] = d[c] || {};
  return d;
}
function saveLocal() { try { localStorage.setItem('s37_data', JSON.stringify(D)); } catch (e) { toast('No pude guardar en este aparato'); } }

function put(col, obj) {
  if (!obj.id) obj.id = C.id();
  obj.u = Date.now(); obj.by = ME;
  D[col][obj.id] = obj; saveLocal(); render(); soon();
  return obj;
}
function remove(col, idv) {
  if (!D[col][idv]) return;
  D[col][idv] = { id: idv, del: 1, u: Date.now(), by: ME };
  saveLocal(); render(); soon();
}
const vivos = c => C.vivos(D, c);

// ---------- sincronización ----------
let tmr = null, syncing = false, again = false;
function soon(ms = 700) { clearTimeout(tmr); tmr = setTimeout(sync, ms); }

async function sync() {
  if (!D.cfg.fileId) return;
  if (!G.valid()) { status('auth'); return; }
  if (syncing) { again = true; return; }
  syncing = true; status('sync');
  try {
    const remote = await G.Drive.readJSON(D.cfg.fileId);
    const { data, push } = C.merge(D, remote);
    D = data; saveLocal();
    if (push) await G.Drive.writeJSON(D.cfg.fileId, D);
    await calSync();
    localStorage.setItem('s37_last', String(Date.now()));
    status('ok');
  } catch (e) {
    console.warn(e);
    status(e.message === 'AUTH' ? 'auth' : e.message === 'OFFLINE' ? 'offline' : 'error', e.message);
  } finally {
    syncing = false; render();
    if (again) { again = false; soon(200); }
  }
}

function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); }
function turnoEv(t, id) {
  const tit = ['Turno', t.especialidad, t.medico && '– ' + t.medico].filter(Boolean).join(' ');
  const desc = [t.llevar && 'Llevar: ' + t.llevar, t.acompana && 'Lo acompaña: ' + t.acompana, t.notas, '— Cargado en 14Salud37'].filter(Boolean).join('\n\n');
  const ev = { id, summary: tit, location: t.lugar || '', description: desc };
  if (t.hora) {
    const [h, m] = t.hora.split(':').map(Number);
    const fin = Math.min(h * 60 + m + 60, 23 * 60 + 59);
    ev.start = { dateTime: `${t.fecha}T${t.hora}:00`, timeZone: G.Cal.TZ };
    ev.end = { dateTime: `${t.fecha}T${C.pad(Math.floor(fin / 60))}:${C.pad(fin % 60)}:00`, timeZone: G.Cal.TZ };
  } else { ev.start = { date: t.fecha }; ev.end = { date: C.addDays(t.fecha, 1) }; }
  return ev;
}
function remEv(r, id) {
  const i = C.remedio(r);
  if (!i.encargar) return null;
  const desc = [`Según la cuenta, se termina el ${C.fmtLargo(i.fin)}.`, r.donde && 'Dónde se encarga: ' + r.donde, r.receta && 'Necesita receta.', '— 14Salud37'].filter(Boolean).join('\n');
  return { id, summary: 'Encargar ' + r.nombre, description: desc,
    start: { dateTime: i.encargar + 'T09:00:00', timeZone: G.Cal.TZ }, end: { dateTime: i.encargar + 'T09:15:00', timeZone: G.Cal.TZ } };
}
async function calSync() {
  const cal = D.cfg.calId; if (!cal) return;
  let H; try { H = JSON.parse(localStorage.getItem('s37_evh')) || {}; } catch (e) { H = {}; }
  const want = {};
  for (const t of Object.values(D.turnos)) want['t37' + t.id] = t.del ? null : turnoEv(t, 't37' + t.id);
  for (const r of Object.values(D.remedios)) want['r37' + r.id] = (r.del || r.activo === false) ? null : remEv(r, 'r37' + r.id);
  let fallo = null;
  try {
    for (const [eid, ev] of Object.entries(want)) {
      const h = ev ? hash(JSON.stringify(ev)) : 'del';
      if (H[eid] === h) continue;
      try { if (ev) await G.Cal.put(cal, ev); else await G.Cal.del(cal, eid); H[eid] = h; }
      catch (e) { if (e.message === 'AUTH' || e.message === 'OFFLINE') throw e; fallo = e; }
    }
  } finally { localStorage.setItem('s37_evh', JSON.stringify(H)); }
  if (fallo) console.warn('Calendario:', fallo);
}

function status(s, msg = '') { st.status = s; st.statusMsg = msg; renderStatus(); }
function renderStatus() {
  const b = $('#st'); if (!b) return;
  if (D.cfg.fileId && !G.valid() && !syncing) st.status = 'auth';
  const m = { ok: ['✓ Al día', 'ok'], sync: ['Sincronizando…', ''], offline: ['Sin conexión', 'warn'], auth: ['Reconectar', 'bad'], error: ['Error al sincronizar', 'bad'] }[st.status] || ['', ''];
  b.textContent = m[0]; b.className = 'pill ' + m[1]; b.hidden = !m[0] || !D.cfg.fileId;
}

// ---------- utilidades de interfaz ----------
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(t._t); t._t = setTimeout(() => { t.hidden = true; }, 3500);
}
function errMsg(e) {
  if (!e) return 'Algo falló';
  if (e.message === 'AUTH') return 'Se venció la sesión de Google: tocá "Reconectar" arriba';
  if (e.message === 'OFFLINE') return 'Sin conexión. Probá de nuevo en un rato';
  if (e.message === 'CERRADO') return 'Se cerró la ventana de Google';
  if (e.message === 'FALTAN_PERMISOS') return 'Hay que marcar todos los permisos (Drive y Calendar) para que funcione';
  return 'Algo falló: ' + e.message.slice(0, 140);
}

let scrollY0 = 0;
function modal(html, cls = '') {
  const m = $('#modal');
  const wasOpen = !m.hidden;
  m.innerHTML = `<div class="sheet ${cls}">${html}</div>`;
  if (!wasOpen) { scrollY0 = window.scrollY; document.body.style.top = -scrollY0 + 'px'; document.body.classList.add('noscroll'); }
  m.hidden = false;
  if (wasOpen) history.replaceState({ m: 1 }, ''); else history.pushState({ m: 1 }, '');
  m.scrollTop = 0;
  return m.firstElementChild;
}
function closeModal(fromPop) {
  const m = $('#modal'); if (m.hidden) return;
  m.hidden = true; m.innerHTML = '';
  document.body.classList.remove('noscroll'); document.body.style.top = ''; window.scrollTo(0, scrollY0);
  if (!fromPop && history.state && history.state.m) history.back();
}
window.addEventListener('popstate', () => closeModal(true));

const head = (title) => `<header class="sh"><button type="button" class="x" data-act="close" aria-label="Cerrar">✕</button><h2>${esc(title)}</h2></header>`;

function fieldHTML(f, v) {
  const val = v ?? f.def ?? '';
  if (f.type === 'check') return `<label class="chk"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}><span>${esc(f.label)}</span></label>${f.help ? `<small class="help">${esc(f.help)}</small>` : ''}`;
  if (f.type === 'html') return f.html;
  const common = `name="${f.k}" ${f.req ? 'required' : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''}`;
  let inp;
  if (f.type === 'textarea') inp = `<textarea ${common} rows="${f.rows || 3}">${esc(val)}</textarea>`;
  else if (f.type === 'select') inp = `<select ${common}>${f.opts.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(ov) === String(val) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
  else if (f.type === 'file') inp = `<input type="file" name="${f.k}" accept="${f.accept || ''}" ${f.req ? 'required' : ''}>`;
  else {
    const type = f.type === 'number' ? 'text' : (f.type || 'text');
    inp = `<input type="${type}" ${common} value="${esc(val)}" ${f.type === 'number' ? 'inputmode="decimal"' : ''} ${f.type === 'tel' ? 'inputmode="tel"' : ''} ${f.type === 'email' ? 'autocapitalize="off"' : ''} ${f.list ? `list="dl-${f.k}"` : ''} autocomplete="off">` +
      (f.list ? `<datalist id="dl-${f.k}">${f.list.map(o => `<option value="${esc(o)}">`).join('')}</datalist>` : '');
  }
  return `<label class="fld" data-k="${f.k}"><span>${esc(f.label)}${f.req ? ' *' : ''}</span>${inp}${f.help ? `<small class="help">${esc(f.help)}</small>` : ''}</label>`;
}
function readForm(fm, fields) {
  const o = {};
  for (const f of fields) {
    const el = fm.elements[f.k]; if (!el) continue;
    if (f.type === 'check') o[f.k] = el.checked;
    else if (f.type === 'file') o[f.k] = el.files[0] || null;
    else if (f.type === 'number') { const s = el.value.trim().replace(',', '.'); o[f.k] = s === '' ? '' : Number(s); }
    else o[f.k] = el.value.trim();
  }
  return o;
}
function openForm(o) {
  const s = modal(`${head(o.title)}<form class="frm" novalidate>${o.intro ? `<p class="muted">${o.intro}</p>` : ''}${o.fields.map(f => fieldHTML(f, o.values && o.values[f.k])).join('')}
    <div class="frm-actions">${o.onDelete ? '<button type="button" class="btn danger" data-del>Borrar</button>' : ''}<button class="btn primary" type="submit">${esc(o.saveLabel || 'Guardar')}</button></div></form>`);
  const fm = $('form', s);
  fm.addEventListener('submit', async (e) => {
    e.preventDefault();
    for (const f of o.fields) {
      if (f.req && f.type !== 'check') {
        const el = fm.elements[f.k];
        if (el && (f.type === 'file' ? !el.files.length : !el.value.trim())) { toast('Falta completar: ' + f.label); el.focus(); return; }
      }
      if (f.type === 'number') {
        const el = fm.elements[f.k]; const s = el && el.value.trim().replace(',', '.');
        if (s && isNaN(Number(s))) { toast('Tiene que ser un número: ' + f.label); el.focus(); return; }
      }
    }
    const btn = $('[type=submit]', fm); btn.disabled = true; const txt = btn.textContent;
    try { if (o.busy) btn.textContent = o.busy; const ok = await o.onSave(readForm(fm, o.fields), fm); if (ok !== false) closeModal(); }
    catch (err) { console.warn(err); toast(errMsg(err)); }
    finally { btn.disabled = false; btn.textContent = txt; }
  });
  if (o.onDelete) $('[data-del]', fm).onclick = () => { if (confirm(o.delMsg || '¿Seguro que querés borrarlo?')) { o.onDelete(); closeModal(); } };
  if (o.after) o.after(fm);
  return fm;
}

// ---------- datos derivados ----------
function recetaVigente(remId) {
  const hoy = C.today();
  return vivos('docs').filter(d => d.tipo === 'Receta' && d.remedioId === remId && d.vence && d.vence >= hoy)
    .sort((a, b) => b.vence.localeCompare(a.vence))[0] || null;
}
const turnosOrden = (a, b) => (a.fecha + (a.hora || '00:00')).localeCompare(b.fecha + (b.hora || '00:00'));
function proximos() { const h = C.today(); return vivos('turnos').filter(t => t.fecha >= h).sort(turnosOrden); }
function pasados() { const h = C.today(); return vivos('turnos').filter(t => t.fecha < h).sort(turnosOrden).reverse(); }
function remActivos() { return vivos('remedios').filter(r => r.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre)); }
const crisisOrden = (a, b) => (b.cuando || '').localeCompare(a.cuando || '');
function edad(nac) { if (!nac) return ''; const n = C.parse(nac), h = new Date(); let e = h.getFullYear() - n.getFullYear(); if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) e--; return e; }
function alertas() {
  const out = [];
  for (const r of remActivos()) {
    const i = C.remedio(r);
    const urge = i.estado === 'encargar' || i.estado === 'sin-stock';
    if (!r.encargado && urge) out.push({ cls: 'bad', ico: '💊', txt: `<b>Encargar ${esc(r.nombre)}</b> — ${i.estado === 'sin-stock' ? 'según la cuenta ya se terminó' : 'alcanza hasta el ' + C.fmt(i.fin)}`, act: 'rem-open', id: r.id });
    else if (!r.encargado && i.estado === 'pronto') out.push({ cls: 'warn', ico: '💊', txt: `Encargar <b>${esc(r.nombre)}</b> ${C.cuando(i.encargar)}`, act: 'rem-open', id: r.id });
    if (r.receta && (urge || i.estado === 'pronto') && !recetaVigente(r.id)) out.push({ cls: 'warn', ico: '📝', txt: `Falta receta vigente de <b>${esc(r.nombre)}</b>`, act: 'rem-open', id: r.id });
  }
  const h = C.today();
  for (const d of vivos('docs')) if (d.tipo === 'Receta' && d.vence && d.vence >= h && C.diff(h, d.vence) <= 5) {
    out.push({ cls: 'warn', ico: '📝', txt: `La receta <b>${esc(d.titulo)}</b> vence ${C.cuando(d.vence)}`, act: 'doc-open', id: d.id });
  }
  for (const t of proximos()) if (C.diff(h, t.fecha) <= 1) out.push({ cls: 'info', ico: '📅', txt: `<b>Turno ${C.cuando(t.fecha)}</b>${t.hora ? ' a las ' + t.hora : ''} — ${esc(t.especialidad || t.medico || '')}${t.llevar ? '<br><small>Llevar: ' + esc(t.llevar) + '</small>' : ''}`, act: 'turno-open', id: t.id });
  return out;
}

// ---------- vistas ----------
const TABS = [['inicio', '🏠', 'Inicio'], ['turnos', '📅', 'Agenda'], ['remedios', '💊', 'Remedios'], ['docs', '📂', 'Papeles'], ['mas', '☰', 'Más']];

function render() {
  renderStatus();
  const v = $('#view'), nav = $('#nav'), fab = $('#fab');
  if (!D.cfg.fileId) { nav.hidden = true; fab.hidden = true; v.innerHTML = vSetup(); return; }
  nav.hidden = false;
  nav.innerHTML = TABS.map(([k, i, l]) => `<button data-act="tab" data-id="${k}" class="${st.tab === k ? 'on' : ''}"><span>${i}</span>${l}</button>`).join('');
  const views = { inicio: vInicio, turnos: vTurnos, remedios: vRemedios, docs: vDocs, mas: vMas };
  v.innerHTML = views[st.tab]();
  const fabs = { turnos: 'turno-new', remedios: 'rem-new', docs: 'doc-new' };
  let f = fabs[st.tab];
  if (st.tab === 'mas' && st.sub === 'medicos') f = 'med-new';
  if (st.tab === 'mas' && st.sub === 'crisis') f = 'crisis-new';
  fab.hidden = !f; fab.dataset.act = f || '';
}

function vInicio() {
  const al = alertas(), px = proximos().slice(0, 3);
  const ult = vivos('crisis').sort(crisisOrden)[0];
  return `${crisisBanner()}${iosBanner()}<h1 class="hoy">${esc(C.fmtLargo(C.today()))}</h1>
  <button class="crisis-btn" data-act="crisis-live">⚡ Crisis ahora<small>Cronómetro, qué hacer y a quién llamar</small></button>
  ${al.length ? `<section class="alerts">${al.map(a => `<button class="alert ${a.cls}" data-act="${a.act}" data-id="${a.id}"><span class="ico">${a.ico}</span><span>${a.txt}</span></button>`).join('')}</section>`
    : `<section class="okbox">✓ No hay nada urgente</section>`}
  ${vTomasHoy()}
  <h2 class="sec">Próximos turnos</h2>
  ${px.length ? px.map(turnoCard).join('') : `<p class="muted">No hay turnos cargados. <button class="link" data-act="turno-new">Cargar uno</button></p>`}
  <h2 class="sec">Rápido</h2>
  <div class="quick">
    <button data-act="turno-new"><span>📅</span>Nuevo turno</button>
    <button data-act="doc-new"><span>📷</span>Guardar receta o papel</button>
    <button data-act="crisis-new"><span>⚡</span>Registrar crisis</button>
    <button data-act="guardia"><span>🚑</span>Ficha de guardia</button>
    <button data-act="buscar-celu" class="span2"><span>📳</span>Hacer sonar su celu</button>
  </div>
  ${ult ? `<p class="muted center">Última crisis registrada: ${esc(C.cuando(ult.cuando.slice(0, 10)))}</p>` : ''}`;
}

function turnoCard(t) {
  const d = C.parse(t.fecha);
  const pas = t.fecha < C.today();
  return `<button class="card turno ${pas ? 'past' : ''}" data-act="turno-open" data-id="${t.id}">
    <div class="date"><b>${d.getDate()}</b><small>${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getMonth()]}</small></div>
    <div class="body"><div class="t1">${esc(t.especialidad || 'Turno')}${t.medico ? ' · ' + esc(t.medico) : ''}</div>
    <div class="t2">${esc(C.cuando(t.fecha))}${t.hora ? ' · ' + esc(t.hora) + ' hs' : ''}${t.lugar ? ' · ' + esc(t.lugar) : ''}</div>
    ${t.acompana ? `<div class="t3">Acompaña: ${esc(t.acompana)}</div>` : ''}</div></button>`;
}

function vTurnos() {
  const seg = `<div class="seg"><button data-act="agenda" data-id="cal" class="${st.agenda === 'cal' ? 'on' : ''}">Calendario</button><button data-act="agenda" data-id="prox" class="${st.agenda === 'prox' ? 'on' : ''}">Próximos</button><button data-act="agenda" data-id="ant" class="${st.agenda === 'ant' ? 'on' : ''}">Anteriores</button></div>`;
  if (st.agenda === 'cal') return `<h1>Agenda</h1>${seg}${vCal()}`;
  st.pasados = st.agenda === 'ant';
  const list = st.pasados ? pasados() : proximos();
  return `<h1>Agenda</h1>${seg}
  ${list.length ? list.map(turnoCard).join('') : `<p class="muted center">${st.pasados ? 'Todavía no hay turnos anteriores.' : 'No hay turnos próximos. Tocá + para cargar uno.'}</p>`}`;
}

// ---------- calendario ----------
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function eventosMes(ym) {
  const map = {};
  const add = (f, o) => { if (f && f.slice(0, 7) === ym) (map[f] = map[f] || []).push(o); };
  for (const t of vivos('turnos')) add(t.fecha, { k: 'turno', o: t, ord: '1' + (t.hora || '') });
  for (const r of remActivos()) { const i = C.remedio(r); if (i.encargar) add(i.encargar, { k: 'enc', o: r, ord: '2' }); }
  for (const d of vivos('docs')) if (d.tipo === 'Receta' && d.vence) add(d.vence, { k: 'vence', o: d, ord: '3' });
  for (const c of vivos('crisis')) if (c.cuando) add(c.cuando.slice(0, 10), { k: 'crisis', o: c, ord: '4' + c.cuando });
  for (const f in map) map[f].sort((a, b) => a.ord.localeCompare(b.ord));
  return map;
}
function vCal() {
  const hoy = C.today(), ym = st.mes || hoy.slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const start = (new Date(y, m - 1, 1).getDay() + 6) % 7, dias = new Date(y, m, 0).getDate();
  const map = eventosMes(ym);
  const sel = st.dia && st.dia.startsWith(ym) ? st.dia : (hoy.startsWith(ym) ? hoy : ym + '-01');
  let cells = '';
  for (let i = 0; i < start; i++) cells += '<i></i>';
  for (let d = 1; d <= dias; d++) {
    const f = ym + '-' + C.pad(d), ev = map[f] || [];
    const kinds = [...new Set(ev.map(e => e.k))];
    cells += `<button data-act="dia" data-id="${f}" class="${f === hoy ? 'hoy' : ''} ${f === sel ? 'sel' : ''} ${f < hoy ? 'past' : ''}"><b>${d}</b><span>${kinds.map(k => `<em class="${k}"></em>`).join('')}</span></button>`;
  }
  const ev = map[sel] || [];
  const item = e => {
    if (e.k === 'turno') return turnoCard(e.o);
    if (e.k === 'enc') return `<button class="card row" data-act="rem-open" data-id="${e.o.id}">💊 <span>Encargar ${esc(e.o.nombre)}<small>${e.o.encargado ? 'Ya encargado ' + esc(C.cuando(e.o.encargado)) : 'Se termina el ' + esc(C.fmt(C.remedio(e.o).fin))}</small></span></button>`;
    if (e.k === 'vence') return `<button class="card row" data-act="doc-open" data-id="${e.o.id}">📝 <span>Vence: ${esc(e.o.titulo)}<small>Receta</small></span></button>`;
    return `<button class="card row" data-act="crisis-open" data-id="${e.o.id}">⚡ <span>${esc(e.o.tipo || 'Crisis')}<small>${esc(e.o.cuando.slice(11, 16))}${e.o.duracion ? ' · ' + esc(e.o.duracion) : ''}</small></span></button>`;
  };
  return `<div class="cal">
    <div class="cal-h"><button data-act="mes" data-id="-1" aria-label="Mes anterior">‹</button><b>${MESES[m - 1]} ${y}</b><button data-act="mes" data-id="1" aria-label="Mes siguiente">›</button></div>
    <div class="cal-g cal-w"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
    <div class="cal-g">${cells}</div>
    <div class="cal-ley"><span><em class="turno"></em>Turno</span><span><em class="enc"></em>Encargar</span><span><em class="vence"></em>Receta vence</span><span><em class="crisis"></em>Crisis</span></div>
  </div>
  <h2 class="sec">${esc(C.fmtLargo(sel))}</h2>
  ${ev.length ? ev.map(item).join('') : '<p class="muted">Nada este día.</p>'}
  <button class="btn wide" data-act="turno-new" data-fecha="${sel}">＋ Turno este día</button>
  ${!hoy.startsWith(ym) ? '<button class="link" data-act="mes" data-id="0">Volver a hoy</button>' : ''}`;
}

// ---------- tomas de hoy ----------
function tomasHoy() {
  const h = C.today(), out = [];
  for (const r of remActivos()) for (const hora of C.tomasDia(r, h)) {
    const id = h + '_' + r.id + '_' + hora.replace(':', '');
    const tk = D.tomas[id];
    out.push({ id, r, hora, ok: !!(tk && !tk.del && tk.ok), by: tk && tk.by });
  }
  return out.sort((a, b) => a.hora.localeCompare(b.hora) || a.r.nombre.localeCompare(b.r.nombre));
}
function vTomasHoy() {
  const l = tomasHoy(); if (!l.length) return '';
  const now = new Date(), ahora = C.pad(now.getHours()) + ':' + C.pad(now.getMinutes());
  const hechas = l.filter(x => x.ok).length;
  return `<h2 class="sec">Hoy le toca <small>${hechas}/${l.length}</small></h2><div class="tomas">
    ${l.map(x => `<button class="toma ${x.ok ? 'ok' : x.hora <= ahora ? 'tarde' : ''}" data-act="toma" data-id="${x.id}">
      <span class="chk-c">${x.ok ? '✓' : ''}</span><b>${x.hora}</b><span class="tn">${esc(x.r.nombre)}${x.r.dosis ? ' <small>' + esc(x.r.dosis) + '</small>' : ''}<small>${esc(C.cantTxt(x.r.cant))} ${Number(x.r.cant) > 1 ? 'pastillas' : 'pastilla'}${x.ok && x.by ? ' · marcó ' + esc(x.by.split('@')[0]) : ''}</small></span></button>`).join('')}
  </div><p class="muted small">Tocá cada toma cuando la tome: así los dos ven si ya tomó.</p>`;
}

// ---------- crisis en vivo ----------
const crT0 = () => Number(localStorage.getItem('s37_cr0') || 0);
const durTxt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + C.pad(s % 60); };
function crisisBanner() {
  const t0 = crT0(); if (!t0) return '';
  return `<button class="crisis-on" data-act="crisis-live">⚡ Crisis en curso · <b data-crono>${durTxt(Date.now() - t0)}</b> · tocá para volver</button>`;
}
function crisisLive() {
  let t0 = crT0(); if (!t0) { t0 = Date.now(); localStorage.setItem('s37_cr0', String(t0)); localStorage.removeItem('s37_cr5'); }
  const f = D.ficha || {};
  const m = (f.emergencias || '').match(/\+?\d[\d\s-]{2,}\d/);
  const tel = m ? m[0].replace(/[^\d+]/g, '') : '';
  const quien = (f.nombre || '').trim().split(/\s+/)[0] || 'Papá';
  const ini = new Date(t0), hhmm = C.pad(ini.getHours()) + ':' + C.pad(ini.getMinutes());
  const msg = `⚡ ${quien} está teniendo una crisis. Empezó a las ${hhmm}.`;
  modal(`<div class="cr-live">
    <p class="cr-t">⚡ Crisis en curso</p>
    <div class="cr-crono" data-crono>${durTxt(Date.now() - t0)}</div>
    <p class="cr-5" data-cr5 hidden>Pasaron 5 minutos: llamá a emergencias ya</p>
    <div class="cr-calls">${tel ? `<a class="btn danger-fill" href="tel:${esc(tel)}">📞 ${esc(f.emergencias.split(/[\d+]/)[0].trim() || 'Emergencias')}</a>` : ''}<a class="btn danger-fill" href="tel:911">📞 911</a></div>
    <ol class="cr-steps">
      <li>Quedate tranquilo/a: el cronómetro ya está midiendo.</li>
      <li>Corré lo que lo pueda lastimar y poné algo blando debajo de la cabeza.</li>
      <li>No lo sujetes ni le pongas nada en la boca.</li>
      <li>Cuando se aflojen los movimientos, ponelo de costado.</li>
      <li>Quedate con él hasta que esté bien despierto.</li>
    </ol>
    <p class="small cr-warn">Llamá a emergencias si dura más de 5 minutos, si viene otra sin que se recupere, si se golpeó fuerte, si le cuesta respirar o si no se despierta. Si el neurólogo le indicó una medicación de rescate, seguí esa indicación.</p>
    <a class="btn wide" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">💬 Avisar por WhatsApp</a>
    <button class="btn primary wide big" data-act="crisis-fin">✓ Terminó la crisis</button>
    <button class="link" data-act="crisis-cancel">Fue una falsa alarma</button>
  </div>`, 'full crisis');
  tick();
}
function tick() {
  const t0 = crT0(); if (!t0) return;
  const ms = Date.now() - t0;
  document.querySelectorAll('[data-crono]').forEach(e => { e.textContent = durTxt(ms); });
  if (ms >= 300000) {
    document.querySelectorAll('[data-cr5]').forEach(e => { e.hidden = false; });
    const sh = document.querySelector('.sheet.crisis'); if (sh) sh.classList.add('alarma');
    if (!localStorage.getItem('s37_cr5')) { localStorage.setItem('s37_cr5', '1'); try { navigator.vibrate && navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) {} }
  }
}
setInterval(tick, 1000);

// ---------- iPhone ----------
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function iosBanner() {
  if (!isIOS() || navigator.standalone || localStorage.getItem('s37_iosok')) return '';
  return `<div class="ios-b"><b>Tenela como app en el iPhone</b><span>Tocá <b>Compartir</b> <span class="ios-share">⬆︎</span> abajo y después <b>"Agregar a inicio"</b>.</span><button class="x" data-act="ios-ok" aria-label="Cerrar">✕</button></div>`;
}

function remCard(r) {
  const i = C.remedio(r);
  const cls = { 'sin-stock': 'bad', encargar: 'bad', pronto: 'warn', ok: 'ok' }[i.estado] || '';
  const total = i.porDia ? Number(r.stock) / i.porDia : 0;
  const pct = total ? Math.max(0, Math.min(100, Math.round(i.dias / total * 100))) : 0;
  let linea = i.estado === 'sin-calculo' ? 'Cargá pastillas por día y cuántas hay para calcular' :
    i.estado === 'sin-stock' ? 'Según la cuenta, ya se terminó' : `Quedan ~${fmtN(i.quedan)} · alcanza hasta el ${C.fmt(i.fin)}`;
  let tag = '';
  if (r.encargado) tag = `<span class="tag info">Encargado ${esc(C.cuando(r.encargado))}</span>`;
  else if (i.estado === 'encargar' || i.estado === 'sin-stock') tag = `<span class="tag bad">Encargar ya</span>`;
  else if (i.estado === 'pronto') tag = `<span class="tag warn">Encargar ${esc(C.cuando(i.encargar))}</span>`;
  else if (i.encargar) tag = `<span class="tag">Encargar el ${esc(C.fmt(i.encargar))}</span>`;
  let rec = '';
  if (r.receta) { const rv = recetaVigente(r.id); rec = rv ? `<span class="tag ok">Receta hasta ${esc(C.fmt(rv.vence))}</span>` : `<span class="tag warn">Sin receta vigente</span>`; }
  return `<div class="card rem ${cls}">
    <button class="rem-main" data-act="rem-open" data-id="${r.id}">
      <div class="t1">${esc(r.nombre)} ${r.dosis ? `<small>${esc(r.dosis)}</small>` : ''}</div>
      ${C.frecTexto(r) || r.horarios ? `<div class="t2">🕒 ${esc([C.frecTexto(r), r.horarios].filter(Boolean).join(' · '))}</div>` : ''}
      <div class="t2">${linea}</div>
      ${i.porDia ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}
      <div class="tags">${tag}${rec}</div>
    </button>
    <div class="rem-acts">
      <button class="btn sm" data-act="rem-llego" data-id="${r.id}">📦 Llegó</button>
      ${r.encargado ? '' : `<button class="btn sm" data-act="rem-encargado" data-id="${r.id}">✓ Lo encargué</button>`}
    </div></div>`;
}

function vRemedios() {
  const act = remActivos();
  const ina = vivos('remedios').filter(r => r.activo === false);
  return `<h1>Remedios</h1>
  ${act.length ? act.map(remCard).join('') : '<p class="muted center">No hay remedios cargados. Tocá + para agregar el primero.</p>'}
  ${ina.length ? `<details class="ina"><summary>Ya no los toma (${ina.length})</summary>${ina.map(r => `<button class="card row" data-act="rem-open" data-id="${r.id}">${esc(r.nombre)} <small>${esc(r.dosis || '')}</small></button>`).join('')}</details>` : ''}
  <p class="muted small">El aviso para encargar llega a los dos celulares por Google Calendar. La cuenta es aproximada: si tenés dudas, contá las pastillas y tocá el remedio → "Corregir cuántas hay".</p>`;
}

const DOC_TIPOS = ['Receta', 'Orden médica', 'Estudio', 'Informe / resumen', 'Carnet / DNI', 'Otro'];
const DOC_ICO = { 'Receta': '💊', 'Orden médica': '📝', 'Estudio': '🔬', 'Informe / resumen': '📄', 'Carnet / DNI': '🪪', 'Otro': '📎' };
function docCard(d) {
  const h = C.today();
  let tag = '';
  if (d.vence) tag = d.vence < h ? `<span class="tag bad">Vencida</span>` : `<span class="tag ${C.diff(h, d.vence) <= 5 ? 'warn' : 'ok'}">Vence ${esc(C.fmt(d.vence))}</span>`;
  return `<button class="card doc" data-act="doc-open" data-id="${d.id}"><span class="ico">${DOC_ICO[d.tipo] || '📎'}</span>
    <div class="body"><div class="t1">${esc(d.titulo)}</div><div class="t2">${esc(d.tipo)} · ${esc(C.fmt(d.fecha))}</div><div class="tags">${tag}</div></div></button>`;
}
function vDocs() {
  let list = vivos('docs').sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (st.docTipo) list = list.filter(d => d.tipo === st.docTipo);
  return `<h1>Recetas y papeles</h1>
  <div class="chips"><button data-act="doctipo" data-id="" class="${!st.docTipo ? 'on' : ''}">Todos</button>${DOC_TIPOS.map(t => `<button data-act="doctipo" data-id="${esc(t)}" class="${st.docTipo === t ? 'on' : ''}">${DOC_ICO[t]} ${esc(t)}</button>`).join('')}</div>
  ${list.length ? list.map(docCard).join('') : '<p class="muted center">No hay nada guardado acá. Tocá + para sacarle una foto a una receta, orden o estudio.</p>'}
  <p class="muted small">Los archivos quedan en una carpeta de Google Drive compartida entre ustedes.</p>`;
}

function vMas() {
  if (st.sub === 'ficha') return vFicha();
  if (st.sub === 'medicos') return vMedicos();
  if (st.sub === 'crisis') return vCrisis();
  if (st.sub === 'ajustes') return vAjustes();
  return `<h1>Más</h1>
  <button class="card row big" data-act="sub" data-id="ficha">🚑 <span>Ficha de guardia<small>Datos, medicación y alergias para una emergencia</small></span></button>
  <button class="card row big" data-act="sub" data-id="crisis">⚡ <span>Registro de crisis<small>Para llevarle al neurólogo</small></span></button>
  <button class="card row big" data-act="sub" data-id="medicos">👨‍⚕️ <span>Médicos y lugares<small>Teléfonos y direcciones</small></span></button>
  <button class="card row big" data-act="sub" data-id="ajustes">⚙️ <span>Ajustes<small>Compartir, avisos, copia de seguridad</small></span></button>`;
}
const back = `<button class="back" data-act="sub" data-id="">‹ Más</button>`;

const FICHA_F = [
  { k: 'nombre', label: 'Nombre y apellido' },
  { k: 'nacimiento', label: 'Fecha de nacimiento', type: 'date' },
  { k: 'dni', label: 'DNI' },
  { k: 'obra', label: 'Obra social / prepaga' },
  { k: 'afiliado', label: 'N.º de afiliado' },
  { k: 'emergencias', label: 'Servicio de emergencias (nombre y teléfono)', ph: 'Ej: el de la obra social' },
  { k: 'grupo', label: 'Grupo sanguíneo' },
  { k: 'alergias', label: 'Alergias', type: 'textarea', rows: 2, ph: 'Si no tiene, poné "Ninguna conocida"' },
  { k: 'diagnosticos', label: 'Diagnósticos y antecedentes', type: 'textarea', rows: 4 },
  { k: 'celu', label: 'Su celular es', type: 'select', opts: [['', '—'], ['android', 'Android (Samsung, Motorola, Xiaomi…)'], ['iphone', 'iPhone']], help: 'Para el botón "Hacer sonar su celu".' },
  { k: 'contactos', label: 'Contactos de emergencia', type: 'textarea', rows: 3, ph: 'Nombre – teléfono' },
  { k: 'notas', label: 'Otras notas importantes', type: 'textarea', rows: 3 }
];
function vFicha() {
  const f = D.ficha || {};
  const vacia = !FICHA_F.some(x => f[x.k]);
  return `${back}<h1>Ficha de guardia</h1>
  ${vacia ? '<p class="muted">Completala una vez y la tienen siempre a mano en el celular para una guardia o una ambulancia.</p>' : ''}
  <div class="row2"><button class="btn primary" data-act="guardia">🚑 Mostrar en grande</button><button class="btn" data-act="ficha-edit">✏️ Editar</button></div>
  ${guardiaHTML(false)}`;
}
function guardiaHTML(big) {
  const f = D.ficha || {};
  const meds = remActivos();
  const docs = vivos('medicos');
  const row = (l, v, cls = '') => v ? `<div class="gr ${cls}"><span>${l}</span><b>${esc(v).replace(/\n/g, '<br>')}</b></div>` : '';
  return `<div class="guardia ${big ? 'big' : ''}">
    ${row('Nombre', f.nombre)}${f.nacimiento ? row('Edad', edad(f.nacimiento) + ' años (' + f.nacimiento.split('-').reverse().join('/') + ')') : ''}
    ${row('DNI', f.dni)}${row('Obra social', [f.obra, f.afiliado && 'N.º ' + f.afiliado].filter(Boolean).join(' · '))}
    ${row('Emergencias', f.emergencias)}${row('Grupo sanguíneo', f.grupo)}
    ${row('Alergias', f.alergias, 'alerta')}${row('Diagnósticos', f.diagnosticos)}
    <div class="gr"><span>Medicación actual</span><b>${meds.length ? meds.map(r => esc(r.nombre) + (r.dosis ? ' ' + esc(r.dosis) : '') + (C.frecTexto(r) || r.horarios ? ' — ' + esc([C.frecTexto(r), r.horarios].filter(Boolean).join(', ')) : '')).join('<br>') : '—'}</b></div>
    ${row('Contactos', f.contactos)}
    ${docs.length ? `<div class="gr"><span>Médicos</span><b>${docs.map(m => esc(m.nombre) + (m.especialidad ? ' (' + esc(m.especialidad) + ')' : '') + (m.tel ? ' ' + esc(m.tel) : '')).join('<br>')}</b></div>` : ''}
    ${row('Notas', f.notas)}
  </div>`;
}

function vMedicos() {
  const list = vivos('medicos').sort((a, b) => a.nombre.localeCompare(b.nombre));
  return `${back}<h1>Médicos y lugares</h1>
  ${list.length ? list.map(m => `<div class="card med"><button class="rem-main" data-act="med-open" data-id="${m.id}"><div class="t1">${esc(m.nombre)}</div><div class="t2">${esc([m.especialidad, m.lugar].filter(Boolean).join(' · '))}</div></button>
    ${m.tel ? `<a class="btn sm" href="tel:${esc(m.tel.replace(/[^\d+]/g, ''))}">📞 Llamar</a>` : ''}</div>`).join('') : '<p class="muted center">Tocá + para agregar un médico, sanatorio o farmacia.</p>'}`;
}

function vCrisis() {
  const list = vivos('crisis').sort(crisisOrden);
  const h = C.today();
  const en = n => list.filter(c => c.cuando && C.diff(c.cuando.slice(0, 10), h) < n).length;
  return `${back}<h1>Registro de crisis</h1>
  <div class="stats"><div><b>${list[0] ? esc(C.cuando(list[0].cuando.slice(0, 10))) : '—'}</b><small>última</small></div><div><b>${en(30)}</b><small>últimos 30 días</small></div><div><b>${en(90)}</b><small>últimos 90 días</small></div></div>
  <button class="crisis-btn" data-act="crisis-live">⚡ Crisis ahora<small>Arranca el cronómetro</small></button>
  <button class="btn wide" data-act="crisis-new">✏️ Anotar una que ya pasó</button>
  <p class="muted small">Si una convulsión dura más de 5 minutos, o vienen una atrás de otra sin que se recupere, llamá a emergencias.</p>
  ${list.map(c => `<button class="card row" data-act="crisis-open" data-id="${c.id}"><span>${esc(c.tipo || 'Crisis')}<small>${esc(C.fmt(c.cuando.slice(0, 10)))} ${esc(c.cuando.slice(11, 16))}${c.duracion ? ' · ' + esc(c.duracion) : ''}</small></span></button>`).join('')}`;
}

function vAjustes() {
  const last = Number(localStorage.getItem('s37_last') || 0);
  const shared = (D.cfg.shared || []);
  return `${back}<h1>Ajustes</h1>
  <section class="box"><h3>Cuenta</h3><p>${esc(ME || '—')}</p>
    <p class="muted small">Última sincronización: ${last ? new Date(last).toLocaleString('es-AR') : 'nunca'}</p>
    <button class="btn wide" data-act="sync">🔄 Sincronizar ahora</button></section>
  <section class="box"><h3>Compartir</h3>
    <p class="muted small">Con quién está compartido: ${shared.length ? shared.map(esc).join(', ') : 'con nadie todavía'}</p>
    <button class="btn primary wide" data-act="share">👥 Invitar a alguien</button></section>
  <section class="box"><h3>Avisos</h3>
    <p class="small">Los avisos de turnos y de encargar remedios los manda la app <b>Google Calendar</b> (2 días antes y unas 12 h antes). En el iPhone conviene instalar Google Calendar y dejarle las notificaciones activadas: el calendario del iPhone no siempre muestra estos avisos.</p></section>
  <section class="box"><h3>Copia de seguridad</h3><button class="btn" data-act="export">⬇️ Descargar copia (JSON)</button></section>
  <section class="box"><h3>Este aparato</h3><button class="btn danger" data-act="unlink">Desvincular este aparato</button>
    <p class="muted small">Borra los datos guardados en este celular (en Google quedan igual).</p></section>
  <p class="muted center small">14Salud37 · v${VERSION}</p>`;
}

// ---------- configuración inicial ----------
function vSetup() {
  if (!G.cid()) return `<div class="setup"><img src="icons/icon-192.png" alt="" class="logo"><h1>14Salud37</h1>
    <p>Para arrancar hace falta el <b>ID de cliente de Google</b> de esta app.</p>
    <p class="muted small">Si te pasaron un link de invitación, abrilo desde ese link y esto se completa solo.</p>
    <label class="fld"><span>ID de cliente</span><input id="cid" autocapitalize="off" autocomplete="off" placeholder="xxxx.apps.googleusercontent.com"></label>
    <button class="btn primary wide" data-act="cid-save">Guardar</button></div>`;
  if (!G.valid()) return `<div class="setup"><img src="icons/icon-192.png" alt="" class="logo"><h1>14Salud37</h1>
    <p>Turnos, remedios, recetas y papeles, compartidos en la familia.</p>
    <button class="btn primary wide" data-act="login">Entrar con Google</button>
    <button class="link" data-act="login-redir">¿No se abre la ventana de Google? Entrá por acá</button>
    <p class="muted small">Google te va a pedir permiso para Drive (donde se guardan los datos y los papeles) y Calendar (para los avisos). Marcá todos los permisos.</p>
    ${G.ready() ? '' : '<p class="muted small">Cargando Google…</p>'}</div>`;
  if (st.setupFound === false) return `<div class="setup"><h1>Primera vez</h1>
    <p>No encontré ningún espacio de 14Salud37 compartido con <b>${esc(ME)}</b>.</p>
    <div class="box"><h3>¿Sos el primero en usarla?</h3><p class="small">Se crea una carpeta en tu Google Drive y un calendario para los avisos.</p>
      <label class="fld"><span>Nombre del calendario</span><input id="calname" value="Salud papá"></label>
      <button class="btn primary wide" data-act="create">Crear el espacio</button></div>
    <div class="box"><h3>¿Te invitaron?</h3><p class="small">Pedile a quien la armó que te invite desde Ajustes → Compartir, con este mismo mail. Después tocá:</p>
      <button class="btn wide" data-act="find">Buscar de nuevo</button></div>
    <button class="link" data-act="logout">Entrar con otra cuenta</button></div>`;
  setTimeout(findSpace, 0);
  return `<div class="setup"><p class="muted center">Buscando tus datos…</p></div>`;
}

let finding = false;
async function findSpace() {
  if (finding) return; finding = true;
  try {
    const me = await G.Drive.me(); ME = me.emailAddress; localStorage.setItem('s37_me', ME);
    const files = await G.Drive.findData();
    if (!files.length) { st.setupFound = false; render(); return; }
    const remote = await G.Drive.readJSON(files[0].id);
    D = C.merge(D, remote).data; D.cfg.fileId = files[0].id;
    if (D.cfg.calId && (D.cfg.owner !== ME)) { try { await G.Cal.subscribe(D.cfg.calId); } catch (e) { console.warn(e); toast('No pude sumar el calendario de avisos: ' + errMsg(e)); } }
    saveLocal(); st.setupFound = true; render(); toast('¡Listo! Ya estás conectado'); soon(100);
  } catch (e) { console.warn(e); st.setupFound = false; render(); toast(errMsg(e)); }
  finally { finding = false; }
}

async function createSpace(btn) {
  btn.disabled = true; btn.textContent = 'Creando…';
  try {
    const name = ($('#calname').value || 'Salud papá').trim();
    const folder = await G.Drive.folder('14Salud37');
    const docs = await G.Drive.folder('Documentos', folder.id);
    const cal = await G.Cal.create(name);
    await G.Cal.setDefaults(cal.id);
    D = C.empty();
    D.cfg = { calId: cal.id, folderId: folder.id, docsId: docs.id, owner: ME, shared: [], creado: C.today() };
    const f = await G.Drive.createJSON(D, folder.id);
    D.cfg.fileId = f.id;
    await G.Drive.writeJSON(f.id, D);
    saveLocal(); st.setupFound = true; render(); status('ok');
    toast('Espacio creado. Ahora invitá a tu vieja desde Más → Ajustes');
  } catch (e) { console.warn(e); toast(errMsg(e)); btn.disabled = false; btn.textContent = 'Crear el espacio'; }
}

// ---------- formularios ----------
const ESPEC = ['Neurología', 'Cardiología', 'Clínica médica', 'Kinesiología', 'Fonoaudiología', 'Laboratorio', 'Estudio / imágenes', 'Odontología', 'Oftalmología', 'Psicología', 'Nutrición'];

function turnoForm(t, fecha) {
  const meds = vivos('medicos').map(m => m.nombre);
  const lugares = [...new Set(vivos('medicos').map(m => m.lugar).concat(vivos('turnos').map(x => x.lugar)).filter(Boolean))];
  openForm({
    title: t ? 'Editar turno' : 'Nuevo turno', values: t || { fecha: fecha || C.today() },
    fields: [
      { k: 'fecha', label: 'Fecha', type: 'date', req: true },
      { k: 'hora', label: 'Hora', type: 'time' },
      { k: 'especialidad', label: 'Especialidad / estudio', list: ESPEC, ph: 'Ej: Neurología' },
      { k: 'medico', label: 'Médico', list: meds },
      { k: 'lugar', label: 'Dónde', list: lugares, ph: 'Sanatorio, consultorio, dirección' },
      { k: 'llevar', label: 'Qué llevar', type: 'textarea', rows: 2, ph: 'Orden, estudios anteriores, carnet, DNI…' },
      { k: 'acompana', label: 'Quién lo acompaña', ph: 'Así nadie se olvida de avisar' },
      { k: 'notas', label: t && t.fecha < C.today() ? 'Qué dijo el médico / indicaciones' : 'Notas', type: 'textarea', rows: 3 }
    ],
    onSave: v => { put('turnos', Object.assign({}, t || {}, v)); toast(t ? 'Turno actualizado' : 'Turno cargado: les va a llegar el aviso a los dos'); },
    onDelete: t ? () => remove('turnos', t.id) : null, delMsg: '¿Borrar este turno? También se borra del calendario.'
  });
}
function turnoOpen(t) {
  const docs = vivos('docs').filter(d => d.turnoId === t.id);
  const med = vivos('medicos').find(m => m.nombre === t.medico);
  const s = modal(`${head(t.especialidad || 'Turno')}
    <div class="det">
      <p class="big">${esc(C.fmtLargo(t.fecha))}${t.hora ? ' · ' + esc(t.hora) + ' hs' : ''}</p>
      ${t.medico ? `<p>👨‍⚕️ ${esc(t.medico)}</p>` : ''}
      ${t.lugar ? `<p>📍 ${esc(t.lugar)} <a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.lugar)}">Cómo llegar</a></p>` : ''}
      ${t.llevar ? `<div class="box"><h3>Llevar</h3><p>${esc(t.llevar).replace(/\n/g, '<br>')}</p></div>` : ''}
      ${t.acompana ? `<p>🤝 Lo acompaña: <b>${esc(t.acompana)}</b></p>` : ''}
      ${t.notas ? `<div class="box"><h3>Notas</h3><p>${esc(t.notas).replace(/\n/g, '<br>')}</p></div>` : ''}
      ${docs.length ? `<h3>Papeles para este turno</h3>${docs.map(docCard).join('')}` : ''}
      <div class="row2">${med && med.tel ? `<a class="btn" href="tel:${esc(med.tel.replace(/[^\d+]/g, ''))}">📞 Llamar</a>` : ''}<button class="btn" data-act="doc-new" data-turno="${t.id}">📷 Agregar papel</button></div>
      <button class="btn primary wide" data-act="turno-edit" data-id="${t.id}">✏️ ${t.fecha < C.today() ? 'Anotar qué dijo / editar' : 'Editar'}</button>
      <p class="muted small">Cargado por ${esc(t.by || '—')}</p>
    </div>`);
  return s;
}

function remForm(r) {
  openForm({
    title: r ? 'Editar remedio' : 'Nuevo remedio',
    values: Object.assign({ margen: 7, receta: true, activo: true, frec: r && !r.frec && r.porDia ? 'sos' : 'horas', cant: 1, desde: '08:00', cadaD: 2, desdeF: C.today(), horaD: '09:00' }, r || {}),
    fields: [
      { k: 'nombre', label: 'Nombre', req: true, ph: 'Como figura en la caja' },
      { k: 'dosis', label: 'Dosis', ph: 'Ej: 500 mg' },
      { k: 'para', label: 'Para qué es', ph: 'Opcional' },
      { k: 'frec', label: '¿Cada cuánto lo toma?', type: 'select', opts: [['horas', 'Todos los días, a horarios fijos'], ['cada', 'Cada tantas horas'], ['dias', 'Cada tantos días (día por medio, semanal…)'], ['sos', 'Solo cuando hace falta']] },
      { k: 'horas', label: '¿A qué hora?', ph: 'Ej: 8 y 20   o   8:30, 14, 21', help: 'Poné todos los horarios del día, separados por coma o "y".' },
      { k: 'cadaH', label: 'Cada cuántas horas', type: 'number', ph: 'Ej: 8' },
      { k: 'desde', label: 'Primera toma del día', type: 'time' },
      { k: 'cadaD', label: 'Cada cuántos días', type: 'number', help: '2 = día por medio · 7 = una vez por semana' },
      { k: 'desdeF', label: 'Un día que le tocó (para contar desde ahí)', type: 'date' },
      { k: 'horaD', label: 'A qué hora', type: 'time' },
      { k: 'cant', label: 'Cuántas pastillas por toma', type: 'number', ph: 'Ej: 1, o 0,5 si es media' },
      { k: 'porDia', label: 'Más o menos cuántas por día (para calcular cuándo encargar)', type: 'number', help: 'Si no sabés, dejalo vacío.' },
      { k: 'horarios', label: 'Aclaración', ph: 'Ej: con el desayuno, después de comer' },
      ...(r ? [] : [{ k: 'stock', label: '¿Cuántas pastillas hay ahora?', type: 'number', help: 'Sumá todas las cajas abiertas y cerradas.' }]),
      { k: 'margen', label: 'Avisar para encargar con cuántos días de anticipación', type: 'number' },
      { k: 'donde', label: 'Dónde se encarga', ph: 'Farmacia, obra social…' },
      { k: 'receta', label: 'Necesita receta', type: 'check' },
      { k: 'notas', label: 'Notas', type: 'textarea', rows: 2 },
      ...(r ? [{ k: 'activo', label: 'Lo sigue tomando', type: 'check', help: 'Si lo dejó, destildá esto: deja de avisar pero queda guardado.' }] : [])
    ],
    after: fm => {
      const show = () => {
        const f = fm.elements.frec.value;
        const vis = { horas: ['horas', 'cant'], cada: ['cadaH', 'desde', 'cant'], dias: ['cadaD', 'desdeF', 'horaD', 'cant'], sos: ['porDia'] }[f];
        for (const k of ['horas', 'cadaH', 'desde', 'cadaD', 'desdeF', 'horaD', 'cant', 'porDia']) $(`[data-k=${k}]`, fm).hidden = !vis.includes(k);
      };
      fm.elements.frec.addEventListener('change', show); show();
    },
    onSave: v => {
      if (v.frec === 'horas' && !C.horasDe(v.horas).length) { toast('Poné al menos un horario, por ejemplo "8 y 20"'); return false; }
      if (v.frec === 'cada' && !(v.cadaH >= 1 && v.cadaH <= 24)) { toast('Cada cuántas horas: un número entre 1 y 24'); return false; }
      if (v.frec === 'dias' && !(v.cadaD >= 1)) { toast('Cada cuántos días: un número desde 1'); return false; }
      if (v.cant === '' || !(v.cant > 0)) v.cant = 1;
      if (v.frec === 'horas') v.horas = C.horasDe(v.horas).join(', ');
      const o = Object.assign({}, r || {}, v);
      if (o.frec !== 'sos') o.porDia = C.porDiaDe(o);
      if (!r) { o.activo = true; o.stockFecha = C.today(); }
      if (o.margen === '') o.margen = 7;
      put('remedios', o); toast('Remedio guardado');
    },
    onDelete: r ? () => remove('remedios', r.id) : null, delMsg: '¿Borrar este remedio? Si solo lo dejó de tomar, mejor destildá "Lo sigue tomando".'
  });
}
function remOpen(r) {
  const i = C.remedio(r);
  const recs = vivos('docs').filter(d => d.remedioId === r.id).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  modal(`${head(r.nombre)}
    <div class="det">
      ${r.dosis ? `<p class="big">${esc(r.dosis)}</p>` : ''}${r.para ? `<p>Para: ${esc(r.para)}</p>` : ''}
      ${C.frecTexto(r) ? `<p>🕒 <b>${esc(C.frecTexto(r))}</b></p>` : ''}${r.horarios ? `<p class="muted">${esc(r.horarios)}</p>` : ''}
      <div class="box">${i.porDia ? `<p>Toma <b>${fmtN(i.porDia)}</b> por día. Quedan aprox. <b>${fmtN(i.quedan)}</b>.</p>
        <p>Alcanza hasta el <b>${esc(C.fmtLargo(i.fin))}</b>. Encargar el <b>${esc(C.fmtLargo(i.encargar))}</b> (${i.margen} días antes).</p>` : '<p>Falta cargar pastillas por día para calcular.</p>'}
        ${r.encargado ? `<p class="tag info">Encargado ${esc(C.cuando(r.encargado))}</p>` : ''}
        ${r.donde ? `<p class="muted">Se encarga en: ${esc(r.donde)}</p>` : ''}</div>
      <div class="row2"><button class="btn" data-act="rem-llego" data-id="${r.id}">📦 Llegó</button>
        ${r.encargado ? `<button class="btn" data-act="rem-noenc" data-id="${r.id}">Desmarcar encargado</button>` : `<button class="btn" data-act="rem-encargado" data-id="${r.id}">✓ Lo encargué</button>`}</div>
      <button class="btn wide" data-act="rem-stock" data-id="${r.id}">🔢 Corregir cuántas hay</button>
      <h3>Recetas</h3>
      ${recs.length ? recs.map(docCard).join('') : '<p class="muted">No hay recetas guardadas para este remedio.</p>'}
      <button class="btn wide" data-act="doc-new" data-rem="${r.id}">📷 Guardar receta</button>
      ${r.notas ? `<div class="box"><h3>Notas</h3><p>${esc(r.notas).replace(/\n/g, '<br>')}</p></div>` : ''}
      <button class="btn primary wide" data-act="rem-edit" data-id="${r.id}">✏️ Editar</button>
    </div>`);
}
function numPrompt(title, label, help, onOk) {
  openForm({ title, fields: [{ k: 'n', label, type: 'number', req: true, help }], saveLabel: 'Listo',
    onSave: v => { if (!(v.n >= 0)) { toast('Poné un número'); return false; } onOk(v.n); } });
}

async function compress(file) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file);
    const max = 2000, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1.5e6) return file;
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise(res => cv.toBlob(b => res(b || file), 'image/jpeg', 0.85));
  } catch (e) { return file; }
}
function docForm(d, pre = {}) {
  const rems = [['', '—']].concat(remActivos().map(r => [r.id, r.nombre]));
  const turns = [['', '—']].concat(proximos().concat(pasados().slice(0, 10)).map(t => [t.id, C.fmt(t.fecha) + ' · ' + (t.especialidad || t.medico || 'Turno')]));
  const vals = d || Object.assign({ tipo: pre.turnoId ? 'Orden médica' : 'Receta', fecha: C.today(), vence: C.addDays(C.today(), 30) }, pre);
  openForm({
    title: d ? 'Editar papel' : 'Guardar papel', values: vals, busy: 'Subiendo…',
    fields: [
      ...(d ? [] : [{ k: 'file', label: 'Foto o PDF', type: 'file', accept: 'image/*,application/pdf', req: true, help: 'En el celu podés sacar la foto en el momento.' }]),
      { k: 'tipo', label: 'Qué es', type: 'select', opts: DOC_TIPOS },
      { k: 'titulo', label: 'Título', ph: 'Ej: Receta Levetiracetam' },
      { k: 'fecha', label: 'Fecha del papel', type: 'date' },
      { k: 'vence', label: 'Vence', type: 'date', help: 'Las recetas suelen valer 30 días: revisá lo que dice la receta.' },
      { k: 'remedioId', label: 'De qué remedio', type: 'select', opts: rems },
      { k: 'turnoId', label: 'Para qué turno', type: 'select', opts: turns },
      { k: 'notas', label: 'Notas', type: 'textarea', rows: 2 }
    ],
    after: fm => {
      const upd = () => { const tp = fm.elements.tipo.value; $('[data-k=vence]', fm).hidden = tp !== 'Receta'; $('[data-k=remedioId]', fm).hidden = tp !== 'Receta'; };
      fm.elements.tipo.addEventListener('change', upd); upd();
      if (!d) fm.elements.tipo.addEventListener('change', () => { if (!fm.elements.titulo.value) fm.elements.titulo.placeholder = fm.elements.tipo.value; });
    },
    onSave: async v => {
      if (v.tipo !== 'Receta') { v.vence = ''; v.remedioId = ''; }
      if (!v.titulo) {
        const rem = v.remedioId && D.remedios[v.remedioId];
        v.titulo = v.tipo + (rem ? ' ' + rem.nombre : '') ;
      }
      if (d) { put('docs', Object.assign({}, d, v)); toast('Guardado'); return; }
      if (!G.valid()) throw new Error('AUTH');
      const blob = await compress(v.file);
      const ext = blob.type === 'application/pdf' ? 'pdf' : 'jpg';
      const name = `${v.fecha || C.today()} ${v.titulo}.${ext}`.replace(/[\\/:*?"<>|]/g, '-');
      const up = await G.Drive.upload(blob, name, blob.type || v.file.type, D.cfg.docsId);
      delete v.file;
      put('docs', Object.assign(v, { fileId: up.id, mime: up.mimeType || blob.type }));
      toast('Guardado en Drive');
    },
    onDelete: d ? () => { remove('docs', d.id); if (d.fileId && G.valid()) G.Drive.trash(d.fileId).catch(e => console.warn(e)); } : null,
    delMsg: '¿Borrar este papel? El archivo va a la papelera de Drive.'
  });
}
async function docOpen(d) {
  const rem = d.remedioId && D.remedios[d.remedioId];
  const tur = d.turnoId && D.turnos[d.turnoId];
  const s = modal(`${head(d.titulo)}
    <div class="det">
      <div class="preview" id="pv"><p class="muted center">Cargando…</p></div>
      <p>${DOC_ICO[d.tipo] || ''} ${esc(d.tipo)} · ${esc(C.fmtLargo(d.fecha))}</p>
      ${d.vence ? `<p>Vence: <b>${esc(C.fmtLargo(d.vence))}</b>${d.vence < C.today() ? ' <span class="tag bad">Vencida</span>' : ''}</p>` : ''}
      ${rem && !rem.del ? `<p>💊 ${esc(rem.nombre)}</p>` : ''}${tur && !tur.del ? `<p>📅 Turno ${esc(C.fmt(tur.fecha))} ${esc(tur.especialidad || '')}</p>` : ''}
      ${d.notas ? `<p>${esc(d.notas)}</p>` : ''}
      <div class="row2"><a class="btn" target="_blank" rel="noopener" href="${G.Drive.link(d.fileId)}">Abrir en Drive</a><a class="btn" id="dl" hidden>⬇️ Descargar</a></div>
      <button class="btn wide" data-act="doc-edit" data-id="${d.id}">✏️ Editar</button>
    </div>`, 'full');
  try {
    const b = await G.Drive.blob(d.fileId);
    const url = URL.createObjectURL(b);
    const pv = $('#pv', s); if (!pv) return;
    const dl = $('#dl', s);
    if (dl) { dl.href = url; dl.download = (d.titulo || 'papel') + (b.type === 'application/pdf' ? '.pdf' : '.jpg'); dl.hidden = false; }
    if (b.type.startsWith('image/')) pv.innerHTML = `<img src="${url}" alt="">`;
    else if (b.type === 'application/pdf' || d.mime === 'application/pdf') await renderPdf(b, pv);
    else pv.innerHTML = '<p class="muted">Abrilo en Drive para verlo.</p>';
  } catch (e) { console.warn(e); const pv = $('#pv', s); if (pv) pv.innerHTML = `<p class="muted center">${esc(errMsg(e))}<br>Probá con "Abrir en Drive".</p>`; }
}

// Visor de PDF propio (pdf.js incluido en la app): el navegador del celu no muestra PDFs dentro de la página
let pdfjs = null;
async function renderPdf(blob, box) {
  const base = new URL('vendor/pdfjs/', document.baseURI).href;
  if (!pdfjs) {
    pdfjs = await import(base + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false,
    standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/' }).promise;
  box.innerHTML = '';
  box.classList.add('pdf');
  const w = box.clientWidth || 360, dpr = Math.min(window.devicePixelRatio || 1, 2.5), max = Math.min(doc.numPages, 15);
  for (let i = 1; i <= max; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: w / page.getViewport({ scale: 1 }).width * dpr });
    const cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    box.appendChild(cv);
    await page.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  }
  if (doc.numPages > max) box.insertAdjacentHTML('beforeend', `<p class="muted center">Se muestran ${max} de ${doc.numPages} páginas. El resto, en "Abrir en Drive".</p>`);
}

function medForm(m) {
  openForm({ title: m ? 'Editar' : 'Nuevo médico o lugar', values: m || {},
    fields: [
      { k: 'nombre', label: 'Nombre', req: true, ph: 'Dr./Dra., sanatorio, farmacia' },
      { k: 'especialidad', label: 'Especialidad', list: ESPEC },
      { k: 'tel', label: 'Teléfono', type: 'tel' },
      { k: 'lugar', label: 'Dirección / lugar' },
      { k: 'notas', label: 'Notas', type: 'textarea', rows: 2, ph: 'Horarios, cómo se pide turno…' }
    ],
    onSave: v => { put('medicos', Object.assign({}, m || {}, v)); },
    onDelete: m ? () => remove('medicos', m.id) : null });
}
function nowLocal() { const d = new Date(); return C.iso(d) + 'T' + C.pad(d.getHours()) + ':' + C.pad(d.getMinutes()); }
function crisisForm(c, pre) {
  openForm({ title: c ? 'Editar crisis' : 'Registrar crisis', values: c || pre || { cuando: nowLocal() },
    intro: c ? '' : 'Anotá lo que puedas, después se completa.',
    fields: [
      { k: 'cuando', label: 'Cuándo', type: 'datetime-local', req: true },
      { k: 'duracion', label: 'Cuánto duró', ph: 'Ej: 2 minutos' },
      { k: 'tipo', label: 'Qué tipo', list: ['Convulsión', 'Ausencia / se quedó tildado', 'Mareo / desmayo', 'Confusión', 'Otro'] },
      { k: 'desc', label: 'Qué pasó', type: 'textarea', rows: 3, ph: 'Qué estaba haciendo, cómo empezó, cómo quedó después' },
      { k: 'hecho', label: 'Qué se hizo', type: 'textarea', rows: 2, ph: 'Medicación de rescate, emergencias, guardia…' },
      { k: 'notas', label: 'Notas (¿se olvidó alguna toma? ¿durmió mal?)', type: 'textarea', rows: 2 }
    ],
    onSave: v => { put('crisis', Object.assign({}, c || {}, v)); toast('Registrado'); },
    onDelete: c ? () => remove('crisis', c.id) : null });
}
function crisisOpen(c) {
  modal(`${head(c.tipo || 'Crisis')}<div class="det">
    <p class="big">${esc(C.fmtLargo(c.cuando.slice(0, 10)))} · ${esc(c.cuando.slice(11, 16))}</p>
    ${c.duracion ? `<p>Duración: <b>${esc(c.duracion)}</b></p>` : ''}
    ${c.desc ? `<div class="box"><h3>Qué pasó</h3><p>${esc(c.desc).replace(/\n/g, '<br>')}</p></div>` : ''}
    ${c.hecho ? `<div class="box"><h3>Qué se hizo</h3><p>${esc(c.hecho).replace(/\n/g, '<br>')}</p></div>` : ''}
    ${c.notas ? `<div class="box"><h3>Notas</h3><p>${esc(c.notas).replace(/\n/g, '<br>')}</p></div>` : ''}
    <button class="btn primary wide" data-act="crisis-edit" data-id="${c.id}">✏️ Editar</button>
    <p class="muted small">Cargado por ${esc(c.by || '—')}</p></div>`);
}

function shareForm() {
  openForm({ title: 'Invitar', saveLabel: 'Invitar', busy: 'Invitando…',
    intro: 'Le comparte la carpeta de Drive y el calendario de avisos, con permiso para cargar y editar.<br><b>Antes:</b> agregá su mail como "usuario de prueba" en Google Cloud (si no, Google no la deja entrar).',
    fields: [{ k: 'email', label: 'Su mail de Google', type: 'email', req: true, ph: 'nombre@gmail.com' }],
    onSave: async v => {
      const email = v.email.toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Ese mail no parece válido'); return false; }
      await G.Drive.share(D.cfg.folderId, email);
      await G.Cal.share(D.cfg.calId, email);
      D.cfg.shared = [...new Set([...(D.cfg.shared || []), email])];
      saveLocal(); await sync();
      inviteLink();
      return false;
    } });
}
function inviteLink() {
  const url = location.origin + location.pathname + '?cid=' + encodeURIComponent(G.cid());
  const msg = 'Te invité a 14Salud37, para llevar los turnos y remedios. Abrí este link en Safari, tocá "Entrar con Google" con tu Gmail y después Compartir → "Agregar a pantalla de inicio": ' + url;
  modal(`${head('Invitación enviada')}<div class="det">
    <p>Listo. Ahora mandale este link para que entre:</p>
    <p class="mono">${esc(url)}</p>
    <a class="btn primary wide" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Mandar por WhatsApp</a>
    <button class="btn wide" data-act="copy" data-id="${esc(url)}">Copiar link</button>
    <p class="muted small">Para que le lleguen los avisos, que instale la app Google Calendar en el iPhone y entre con el mismo mail.</p></div>`);
}

// ---------- acciones ----------
const A = {
  close: () => closeModal(),
  tab: (id) => { st.tab = id; st.sub = null; render(); window.scrollTo(0, 0); },
  sub: (id) => { st.sub = id || null; render(); window.scrollTo(0, 0); },
  pasados: (id) => { st.pasados = id === '1'; render(); },
  doctipo: (id) => { st.docTipo = id; render(); },
  'turno-new': (id, el) => turnoForm(null, el.dataset.fecha),
  agenda: (id) => { st.agenda = id; render(); },
  mes: (id) => {
    if (id === '0') { st.mes = null; st.dia = null; render(); return; }
    const [y, m] = (st.mes || C.today().slice(0, 7)).split('-').map(Number);
    const d = new Date(y, m - 1 + Number(id), 1); st.mes = d.getFullYear() + '-' + C.pad(d.getMonth() + 1); st.dia = null; render();
  },
  dia: (id) => { st.dia = id; render(); },
  toma: (id) => {
    const tk = D.tomas[id];
    if (tk && !tk.del && tk.ok) remove('tomas', id);
    else { const [f, rid, hm] = id.split('_'); put('tomas', { id, fecha: f, rem: rid, hora: hm.slice(0, 2) + ':' + hm.slice(2), ok: true, cuando: new Date().toISOString() }); }
  },
  'crisis-live': () => crisisLive(),
  'crisis-fin': () => {
    const t0 = crT0(); if (!t0) { closeModal(); return; }
    const ms = Date.now() - t0, s = Math.round(ms / 1000);
    localStorage.removeItem('s37_cr0'); localStorage.removeItem('s37_cr5');
    const d = new Date(t0);
    crisisForm(null, { cuando: C.iso(d) + 'T' + C.pad(d.getHours()) + ':' + C.pad(d.getMinutes()), duracion: (s >= 60 ? Math.floor(s / 60) + ' min ' : '') + (s % 60) + ' s', tipo: 'Convulsión' });
    render();
  },
  'crisis-cancel': () => { if (!confirm('¿Fue una falsa alarma? No se guarda nada.')) return; localStorage.removeItem('s37_cr0'); localStorage.removeItem('s37_cr5'); closeModal(); render(); },
  'ios-ok': () => { localStorage.setItem('s37_iosok', '1'); render(); },
  'login-redir': () => G.loginRedirect(ME),
  'turno-open': (id) => D.turnos[id] && turnoOpen(D.turnos[id]),
  'turno-edit': (id) => turnoForm(D.turnos[id]),
  'rem-new': () => remForm(null),
  'rem-open': (id) => D.remedios[id] && remOpen(D.remedios[id]),
  'rem-edit': (id) => remForm(D.remedios[id]),
  'rem-encargado': (id) => { const r = D.remedios[id]; put('remedios', Object.assign({}, r, { encargado: C.today() })); toast('Marcado como encargado'); if (!$('#modal').hidden) remOpen(D.remedios[id]); },
  'rem-noenc': (id) => { const r = D.remedios[id]; put('remedios', Object.assign({}, r, { encargado: '' })); remOpen(D.remedios[id]); },
  'rem-llego': (id) => {
    const r = D.remedios[id];
    numPrompt('Llegó ' + r.nombre, '¿Cuántas pastillas llegaron?', 'Se suman a las que quedaban.', n => {
      const q = C.remedio(r).quedan;
      put('remedios', Object.assign({}, r, { stock: q + n, stockFecha: C.today(), encargado: '' }));
      toast('Ahora hay ~' + fmtN(q + n));
    });
  },
  'rem-stock': (id) => {
    const r = D.remedios[id];
    numPrompt('Corregir ' + r.nombre, '¿Cuántas pastillas hay ahora?', 'Contá todas, abiertas y cerradas.', n => {
      put('remedios', Object.assign({}, r, { stock: n, stockFecha: C.today() })); toast('Actualizado');
    });
  },
  'doc-new': (id, el) => docForm(null, { remedioId: el.dataset.rem || '', turnoId: el.dataset.turno || '' }),
  'doc-open': (id) => D.docs[id] && docOpen(D.docs[id]),
  'doc-edit': (id) => docForm(D.docs[id]),
  'med-new': () => medForm(null),
  'med-open': (id) => medForm(D.medicos[id]),
  'crisis-new': () => crisisForm(null),
  'crisis-open': (id) => D.crisis[id] && crisisOpen(D.crisis[id]),
  'crisis-edit': (id) => crisisForm(D.crisis[id]),
  'ficha-edit': () => openForm({ title: 'Ficha de guardia', values: D.ficha, fields: FICHA_F,
    onSave: v => { D.ficha = Object.assign({}, D.ficha, v, { u: Date.now(), by: ME }); saveLocal(); render(); soon(); toast('Ficha guardada'); } }),
  'buscar-celu': () => {
    const t = (D.ficha || {}).celu;
    if (!t) { toast('Primero elegí qué celular tiene: Más → Ficha de guardia → Editar → "Su celular es"'); return; }
    const and = t === 'android';
    modal(`${head('Hacer sonar su celu')}<div class="det">
      <p>Se abre <b>${and ? 'Encontrar (Find Hub) de Google' : 'Buscar de Apple (iCloud)'}</b>. Entrá con <b>la cuenta ${and ? 'de Google' : 'de Apple'} de su celular</b> y tocá <b>"Reproducir sonido"</b>: suena fuerte aunque esté en silencio.</p>
      <a class="btn primary wide" target="_blank" rel="noopener" href="${and ? 'https://www.google.com/android/find' : 'https://www.icloud.com/find'}">📳 Abrir y hacer sonar</a>
      <div class="box"><h3>Para que ande</h3><p class="small">${and
        ? 'En su celular: Ajustes → Google → Encontrar mi dispositivo (o Find Hub) activado, con ubicación prendida y conectado a internet.'
        : 'En su iPhone: Ajustes → su nombre → Buscar → Buscar mi iPhone activado, conectado a internet.'}</p>
        <p class="small">La contraseña de su cuenta no se guarda en esta app: guardala en el gestor de contraseñas de tu celu o de la compu para que se complete sola.</p></div>
    </div>`);
  },
  guardia: () => modal(`${head('Ficha de guardia')}${guardiaHTML(true)}`, 'full'),
  share: () => shareForm(),
  copy: (id) => { navigator.clipboard && navigator.clipboard.writeText(id).then(() => toast('Copiado'), () => toast('No pude copiar')); },
  sync: () => sync(),
  export: () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(D, null, 1)], { type: 'application/json' }));
    a.download = '14salud37-copia-' + C.today() + '.json'; a.click();
  },
  logout: () => { if (!confirm('¿Salir de la cuenta de Google en este aparato?')) return; G.logout(); st.setupFound = undefined; render(); },
  unlink: () => {
    if (!confirm('¿Desvincular este aparato? Se borran los datos de este celular (en Google quedan).')) return;
    G.logout(); ['s37_data', 's37_me', 's37_evh', 's37_last'].forEach(k => localStorage.removeItem(k));
    D = C.empty(); ME = ''; st.setupFound = undefined; st.tab = 'inicio'; render();
  },
  'cid-save': () => { const v = $('#cid').value.trim(); if (!/\.apps\.googleusercontent\.com$/.test(v)) { toast('Tiene que terminar en .apps.googleusercontent.com'); return; } localStorage.setItem('s37_cid', v); G.init(); render(); },
  login: async () => {
    if (navigator.standalone) { G.loginRedirect(ME); return; }
    try { await G.login(''); st.setupFound = undefined; render(); if (D.cfg.fileId) sync(); }
    catch (e) { toast(errMsg(e)); }
  },
  find: () => { st.setupFound = undefined; render(); },
  create: (id, el) => createSpace(el)
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) { if (e.target.id === 'modal') closeModal(); return; }
  const fn = A[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset.id, el); }
});
$('#st').addEventListener('click', () => {
  if (st.status === 'auth') A.login();
  else if (st.status === 'error') { toast(st.statusMsg ? 'Detalle: ' + st.statusMsg.slice(0, 160) : 'Probando de nuevo'); sync(); }
  else sync();
});

// ---------- arranque ----------
(function boot() {
  const p = new URLSearchParams(location.search);
  if (p.get('cid')) { localStorage.setItem('s37_cid', p.get('cid')); history.replaceState(null, '', location.pathname); }
  const red = G.handleRedirect();
  if (red && red !== 'ok') setTimeout(() => toast(red === 'FALTAN_PERMISOS' ? errMsg(new Error(red)) : 'Google no dejó entrar (' + red + ')'), 300);
  if (red === 'ok') { st.setupFound = undefined; setTimeout(() => { if (D.cfg.fileId) sync(); }, 300); }
  render();
  const tryInit = () => { if (G.ready()) { G.init(); render(); if (D.cfg.fileId) sync(); } else setTimeout(tryInit, 300); };
  tryInit();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D.cfg.fileId) { render(); sync(); } });
  window.addEventListener('online', () => sync());
  setInterval(() => { if (!document.hidden) sync(); }, 120000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
