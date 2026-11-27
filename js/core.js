// 14Salud37 — lógica pura (fechas, stock de remedios, mezcla de datos entre los dos celulares)
'use strict';

const Core = (() => {
  const COLS = ['turnos', 'remedios', 'medicos', 'docs', 'crisis', 'tomas'];
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 86400000); // b - a, en días
  const fmt = s => { if (!s) return ''; const d = parse(s); return DIAS[d.getDay()] + ' ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1); };
  const fmtLargo = s => { if (!s) return ''; const d = parse(s); return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' de ' + d.getFullYear() : ''); };
  const cuando = s => {
    const n = diff(today(), s);
    if (n === 0) return 'hoy'; if (n === 1) return 'mañana'; if (n === -1) return 'ayer';
    if (n > 1 && n < 7) return 'en ' + n + ' días';
    if (n < 0) return 'hace ' + (-n) + ' días';
    return fmt(s);
  };
  const id = () => Date.now().toString(32) + Math.floor(Math.random() * 32 ** 4).toString(32).padStart(4, '0');

  function empty() { return { v: 1, cfg: {}, ficha: { u: 0 }, turnos: {}, remedios: {}, medicos: {}, docs: {}, crisis: {}, tomas: {} }; }

  // Mezcla: por cada ítem gana la versión con "u" (última edición) más nueva.
  // Devuelve también si hace falta subir (lo local tiene algo que lo remoto no).
  function merge(local, remote) {
    local = local || empty(); remote = remote || empty();
    const out = empty();
    let push = false;
    const rc = remote.cfg || {}, lc = local.cfg || {};
    out.cfg = Object.assign({}, rc, lc);
    const sh = [...new Set([...(rc.shared || []), ...(lc.shared || [])])];
    if (sh.length) out.cfg.shared = sh;
    const norm = o => JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]]));
    if (norm(out.cfg) !== norm(rc)) push = true;
    const lf = local.ficha || { u: 0 }, rf = remote.ficha || { u: 0 };
    out.ficha = (lf.u || 0) > (rf.u || 0) ? lf : rf;
    if ((lf.u || 0) > (rf.u || 0)) push = true;
    for (const c of COLS) {
      const L = local[c] || {}, R = remote[c] || {};
      for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
        const a = L[k], b = R[k];
        if (a && (!b || (a.u || 0) > (b.u || 0))) { out[c][k] = a; push = true; }
        else out[c][k] = b;
      }
    }
    return { data: out, push };
  }

  // Horarios de toma: "8 y 20", "08:00, 14:30", "8.30" → ['08:00','08:30',...]
  function horasDe(txt) {
    const out = []; const re = /(\d{1,2})(?:[:.h](\d{2}))?/g; let m;
    while ((m = re.exec(txt || ''))) { const h = +m[1], mi = +(m[2] || 0); if (h < 24 && mi < 60) out.push(pad(h) + ':' + pad(mi)); }
    return [...new Set(out)].sort();
  }
  // Tomas de un remedio en una fecha
  function tomasDia(r, fecha) {
    if (r.frec === 'horas') return horasDe(r.horas);
    if (r.frec === 'cada') {
      const n = Number(r.cadaH) || 0; if (n < 1 || n > 24) return [];
      const [h, mi] = (r.desde || '08:00').split(':').map(Number); const out = [];
      for (let t = h * 60 + mi; t < h * 60 + mi + 1440; t += n * 60) { const x = t % 1440; out.push(pad(Math.floor(x / 60)) + ':' + pad(x % 60)); }
      return [...new Set(out)].sort();
    }
    if (r.frec === 'dias') {
      const n = Number(r.cadaD) || 1, dd = diff(r.desdeF || fecha, fecha);
      if (dd < 0 || dd % n) return [];
      return horasDe(r.horaD || '09:00').slice(0, 1);
    }
    return [];
  }
  function porDiaDe(r) {
    const cant = Number(r.cant) || 1;
    if (r.frec === 'horas' && horasDe(r.horas).length) return horasDe(r.horas).length * cant;
    if (r.frec === 'cada' && Number(r.cadaH) >= 1) return Math.round(24 / Number(r.cadaH) * cant * 100) / 100;
    if (r.frec === 'dias') return Math.round(cant / (Number(r.cadaD) || 1) * 1000) / 1000;
    return Number(r.porDia) || 0;
  }
  const cantTxt = n => { n = Number(n) || 1; return n === 0.5 ? '½' : n === 0.25 ? '¼' : String(n).replace('.', ','); };
  const listaY = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1];
  function frecTexto(r) {
    const c = Number(r.cant) || 1, cu = c === 1 ? '' : ` (${cantTxt(c)} por toma)`;
    if (r.frec === 'horas' && horasDe(r.horas).length) return `Todos los días a las ${listaY(horasDe(r.horas))}${cu}`;
    if (r.frec === 'cada' && Number(r.cadaH) >= 1) return `Cada ${r.cadaH} horas (${tomasDia(r, today()).join(' · ')})${cu}`;
    if (r.frec === 'dias') { const n = Number(r.cadaD) || 1; return (n === 1 ? 'Todos los días' : n === 2 ? 'Día por medio' : n === 7 ? 'Una vez por semana' : `Cada ${n} días`) + ` a las ${(r.horaD || '09:00')}${cu}`; }
    if (r.frec === 'sos') return 'Solo cuando hace falta';
    return '';
  }

  // Remedios: cuánto queda y cuándo encargar.
  function remedio(r, hoy = today()) {
    const porDia = porDiaDe(r);
    const stock = Number(r.stock) || 0;
    const margen = r.margen === '' || r.margen == null ? 7 : Number(r.margen);
    if (!porDia || !r.stockFecha) return { porDia, quedan: stock, dias: null, fin: null, encargar: null, estado: 'sin-calculo' };
    const usados = Math.max(0, diff(r.stockFecha, hoy)) * porDia;
    const quedan = Math.max(0, Math.round((stock - usados) * 10) / 10);
    const totalDias = Math.floor(stock / porDia);
    const fin = addDays(r.stockFecha, totalDias);
    const encargar = addDays(fin, -margen);
    const dias = diff(hoy, fin);
    let estado = 'ok';
    if (dias <= 0) estado = 'sin-stock';
    else if (diff(hoy, encargar) <= 0) estado = 'encargar';
    else if (diff(hoy, encargar) <= 3) estado = 'pronto';
    return { porDia, quedan, dias: Math.max(0, dias), fin, encargar, estado, margen };
  }

  function vivos(D, c) { return Object.values(D[c] || {}).filter(x => x && !x.del); }

  return { COLS, pad, iso, parse, today, addDays, diff, fmt, fmtLargo, cuando, id, empty, merge, remedio, vivos, horasDe, tomasDia, porDiaDe, frecTexto, cantTxt };
})();
if (typeof module !== 'undefined') module.exports = Core;
