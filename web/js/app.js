// =====================================================================
//  APP · pantallas y lógica de interfaz
// =====================================================================
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hoyISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
const hora = iso => new Date(iso).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' });
let YO = null, CFG = {}, PALCOS = [];

function toast(t, err) { const d = document.createElement('div'); d.className = 'toast' + (err ? ' err' : ''); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), err ? 4500 : 2800) }
function errMsg(e) { const m = e && e.message || String(e); return m === 'SIN_CONEXION' ? 'Sin conexión a internet. Intenta de nuevo.' : m }

const ROLES = { admin: 'Administrador', emisor: 'Emisión', control: 'Control', pendiente: 'Pendiente' };
const TABS = {
  admin: [['tPanel', 'Panel en vivo'], ['tEmitir', 'Emitir pases'], ['tEventos', 'Eventos'], ['tPuerta', 'Puerta'], ['tAjustes', 'Ajustes']],
  emisor: [['tEmitir', 'Emitir pases'], ['tEventos', 'Eventos']],
  control: [['tPuerta', 'Puerta'], ['tPanel', 'Ocupación']]
};

// ---------------------------------------------------------------- inicio
async function iniciar() {
  window.addEventListener('online', () => $('bannerOff').classList.add('hide'));
  window.addEventListener('offline', () => $('bannerOff').classList.remove('hide'));
  if (!navigator.onLine) $('bannerOff').classList.remove('hide');
  if (API.DEMO) { $('boxDemo').classList.remove('hide'); $('bannerDemo').classList.remove('hide') }
  YO = await API.perfil();
  if (!YO) return mostrarLogin();
  $('vLogin').classList.add('hide'); $('vApp').classList.remove('hide');
  $('yoNombre').textContent = YO.nombre; $('yoRol').textContent = ROLES[YO.rol] || YO.rol;
  if (!YO.activo || YO.rol === 'pendiente') { $('tPend').classList.remove('hide'); return }
  [CFG, PALCOS] = await Promise.all([API.config(), API.palcos()]);
  const tabs = TABS[YO.rol] || [];
  $('tabs').innerHTML = tabs.map(([id, t]) => `<button data-t="${id}">${t}</button>`).join('');
  $('tabs').onclick = e => { const b = e.target.closest('button'); if (b) ir(b.dataset.t) };
  if (API.DEMO && YO.rol === 'admin') $('aDemo').classList.remove('hide');
  const guardada = sessionStorage.getItem('tmc_tab');
  ir(tabs.some(t => t[0] === guardada) ? guardada : tabs[0][0]);
}
let tabActual = null;
function ir(id) {
  tabActual = id; try { sessionStorage.setItem('tmc_tab', id) } catch (e) {}
  document.querySelectorAll('#vApp main').forEach(m => m.classList.toggle('hide', m.id !== id));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === id));
  if (id !== 'tPuerta') Puerta.detener();
  if (id !== 'tPanel') Panel.parar();
  ({ tEmitir: Emitir.abrir, tEventos: Eventos.abrir, tPanel: Panel.abrir, tPuerta: Puerta.abrir, tAjustes: Ajustes.abrir }[id] || (() => {}))();
}
$('bSalir').onclick = async () => { Puerta.detener(); await API.logout(); location.reload() };

// ---------------------------------------------------------------- login
function mostrarLogin() {
  $('vApp').classList.add('hide'); $('vLogin').classList.remove('hide');
  const entrar = async () => {
    $('lMsg').textContent = ''; $('lEntrar').disabled = true;
    try { await API.login($('lCorreo').value, $('lClave').value); location.reload() }
    catch (e) { $('lMsg').textContent = errMsg(e); $('lEntrar').disabled = false }
  };
  $('lEntrar').onclick = entrar; $('lClave').onkeydown = e => { if (e.key === 'Enter') entrar() };
  $('lIrReg').onclick = () => { $('boxLogin').classList.add('hide'); $('boxReg').classList.remove('hide') };
  $('rVolver').onclick = () => { $('boxReg').classList.add('hide'); $('boxLogin').classList.remove('hide') };
  $('rEnviar').onclick = async () => {
    const n = $('rNombre').value.trim(), c = $('rCorreo').value.trim(), k = $('rClave').value;
    if (!n || !c || k.length < 8) { $('rMsg').className = 'msg err'; $('rMsg').textContent = 'Completa nombre, correo y una contraseña de al menos 8 caracteres.'; return }
    try { await API.registrar(c, k, n); if (await API.perfil()) return location.reload(); $('rMsg').className = 'msg'; $('rMsg').textContent = 'Solicitud enviada. Inicia sesión con tu correo y contraseña; el administrador activará tu cuenta.' }
    catch (e) { $('rMsg').className = 'msg err'; $('rMsg').textContent = errMsg(e) }
  };
  document.querySelectorAll('[data-demo]').forEach(b => b.onclick = () => { $('lCorreo').value = b.dataset.demo; $('lClave').value = 'demo1234'; entrar() });
}

// ---------------------------------------------------------------- EMITIR
const Emitir = (() => {
  let iniciado = false, tmr;
  const datos = () => ({
    evento: $('eNombre').value.trim(), fecha: Pases.fmtFecha($('eFecha').value), hora: Pases.fmtHora($('eHora').value),
    lugar: $('eLugar').value, puerta: $('ePuerta').value, beneficiario: $('eBenef').value, qrpos: CFG.qr_posicion || 'frente'
  });
  function cantidades() { return [...document.querySelectorAll('#ePalcos input')].map(i => ({ palco_id: +i.dataset.id, cantidad: Math.max(0, Math.min(+i.max, parseInt(i.value) || 0)) })) }
  function refrescar() { clearTimeout(tmr); tmr = setTimeout(dibujar, 120) }
  async function dibujar() {
    await Pases.preparar(); const d = datos();
    $('eFmt').textContent = d.fecha && d.hora ? `En el pase dirá: “${d.fecha}” · “${d.hora}”` : '';
    const total = cantidades().reduce((a, b) => a + b.cantidad, 0);
    const hojas = cantidades().reduce((a, b) => a + Math.ceil(b.cantidad / 6) * 2, 0);
    $('eTot').innerHTML = `Total: <b>${total}</b> pases · <b>${hojas}</b> hojas A4 (anverso + reverso)`;
    const p = { serial: CFG.prefijo_serie + '-' + ($('eFecha').value || hoyISO()).slice(0, 4) + '-00000', palco_nombre: (PALCOS[0] || {}).nombre || 'PALCO', qr: 'TMC2|VISTA-PREVIA|0000000000000000' };
    Pases.frente($('cF').getContext('2d'), { ...d, evento: d.evento || 'Nombre del evento' }, p); Pases.reverso($('cB').getContext('2d'), d, p);
  }
  async function abrir() {
    if (iniciado) return refrescar(); iniciado = true;
    $('eFecha').value = hoyISO(); $('eFecha').min = hoyISO();
    $('eLugar').value = CFG.lugar || ''; $('ePuerta').value = CFG.puerta || ''; $('eBenef').value = CFG.beneficiario || '';
    $('ePalcos').innerHTML = PALCOS.filter(p => p.activo).map(p => `<tr><td>${esc(p.nombre)}</td><td class="num">${p.cupo}</td><td class="num"><input type="number" min="0" max="${p.cupo}" value="${p.cupo}" data-id="${p.id}" style="width:80px;text-align:center"></td></tr>`).join('');
    document.querySelectorAll('#tEmitir input').forEach(i => i.addEventListener('input', refrescar));
    $('eGo').onclick = emitir; dibujar();
  }
  async function emitir() {
    const d = datos(), cant = cantidades().filter(c => c.cantidad > 0), total = cant.reduce((a, b) => a + b.cantidad, 0);
    $('eMsg').className = 'msg';
    if (!d.evento || !d.fecha || !d.hora) { $('eMsg').className = 'msg err'; $('eMsg').textContent = 'Completa el nombre del evento, la fecha y la hora.'; return }
    if (!total) { $('eMsg').className = 'msg err'; $('eMsg').textContent = 'Indica cuántos pases emitir.'; return }
    if (!confirm(`Se emitirán ${total} pases para “${d.evento}”\n${d.fecha} · ${d.hora}\n\nCada pase queda registrado y solo será válido ese día. ¿Continuar?`)) return;
    $('eGo').disabled = true; $('eBar').classList.remove('hide'); $('eBar').firstElementChild.style.width = '0';
    try {
      $('eMsg').textContent = 'Registrando pases en el sistema…';
      const pases = await API.rpc('emitir_pases', { p_nombre: d.evento, p_fecha: $('eFecha').value, p_hora: $('eHora').value, p_lugar: d.lugar, p_puerta: d.puerta, p_beneficiario: d.beneficiario, p_cantidades: cant });
      $('eMsg').textContent = 'Generando el Word…';
      const blob = await Pases.word(d, pases, f => $('eBar').firstElementChild.style.width = (f * 100) + '%');
      Pases.descargar(blob, `Pases_${Pases.slug(d.evento)}_${$('eFecha').value.replace(/-/g, '')}.docx`);
      $('eMsg').innerHTML = `✅ Listo: <b>${pases.length} pases</b> emitidos (${esc(pases[0].serial)} a ${esc(pases[pases.length - 1].serial)}). Si necesitas volver a descargar el Word, búscalo en <b>Eventos</b>.`;
      Eventos.invalidar();
    } catch (e) { $('eMsg').className = 'msg err'; $('eMsg').textContent = errMsg(e) }
    $('eGo').disabled = false; setTimeout(() => $('eBar').classList.add('hide'), 1500);
  }
  return { abrir, recargar() { iniciado = false } };
})();

// ---------------------------------------------------------------- EVENTOS
const Eventos = (() => {
  let lista = [], sel = null, sucio = true;
  const RES = { ok: ['Ingresó', 'ok'], reingreso: ['Reingresó', 'ok'], salida: ['Salida', 'warn'], usado: ['Ya usado', 'bad'], falso: ['FALSO', 'bad'], invalido: ['No válido', 'bad'], anulado: ['Anulado', 'bad'], otra_fecha: ['Otra fecha', 'warn'] };
  async function abrir() {
    if (sucio) { try { lista = await API.rpc('lista_eventos', {}); sucio = false } catch (e) { toast(errMsg(e), 1) } }
    $('evLista').innerHTML = lista.length ? lista.map(e => {
      const [y, m, d] = e.fecha.split('-'); const mes = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SET', 'OCT', 'NOV', 'DIC'][+m - 1];
      return `<div class="ev${e.id === sel ? ' on' : ''}" data-id="${e.id}"><div class="f"><b>${+d}</b>${mes} ${y.slice(2)}</div><div class="t"><b>${esc(e.nombre)}</b><span>${esc(Pases.fmtHora(e.hora))} · ${e.emitidos} pases · ${e.ingresados} ingresaron${e.anulados ? ` · ${e.anulados} anulados` : ''}</span></div>${e.fecha === hoyISO() ? '<span class="pill">HOY</span>' : ''}</div>`;
    }).join('') : '<p class="hint">Todavía no hay eventos. Emite los primeros pases en “Emitir pases”.</p>';
    document.querySelectorAll('#evLista .ev').forEach(d => d.onclick = () => detalle(+d.dataset.id));
    if (sel) detalle(sel);
  }
  async function detalle(id) {
    sel = id; document.querySelectorAll('#evLista .ev').forEach(d => d.classList.toggle('on', +d.dataset.id === id));
    let r; try { r = await API.rpc('resumen_evento', { p_evento: id }) } catch (e) { return toast(errMsg(e), 1) }
    const puedeEmitir = ['admin', 'emisor'].includes(YO.rol);
    const t = r.palcos.reduce((a, p) => (a.e += p.emitidos, a.i += p.ingresaron, a.n += p.anulados, a), { e: 0, i: 0, n: 0 });
    $('evDet').innerHTML = `
      <h2>${esc(r.evento.nombre)}</h2>
      <p class="hint" style="margin-top:-6px">${esc(Pases.fmtFecha(r.evento.fecha))} · ${esc(Pases.fmtHora(r.evento.hora))} · ${t.e} válidos · ${t.i} ingresaron · ${t.n} anulados</p>
      <table><thead><tr><th>Palco</th><th class="num">Cupo</th><th class="num">Válidos</th><th class="num">Anulados</th><th class="num">Ingresaron</th></tr></thead><tbody>
      ${r.palcos.map(p => `<tr><td>${esc(p.nombre)}</td><td class="num">${p.cupo}</td><td class="num">${p.emitidos}</td><td class="num">${p.anulados}</td><td class="num">${p.ingresaron}</td></tr>`).join('')}</tbody></table>
      ${puedeEmitir ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn" id="dWord">⬇ Descargar Word de pases válidos</button></div>
      <div class="bar hide" id="dBar"><i></i></div>
      <h3 style="margin-top:20px">Anular o reemplazar un pase</h3>
      <p class="hint" style="margin-top:-6px">Usa <b>Reemplazar</b> si el invitado perdió o dañó su pase: se anula el anterior y se descarga uno nuevo con otra serie. Usa <b>Anular</b> si el pase no debe usarse más.</p>
      <div class="r2"><div><label>Serie del pase</label><input id="dSerie" placeholder="TMC-COR-2026-00012"></div><div><label>Motivo</label><input id="dMotivo" placeholder="Perdido, dañado, error…"></div></div>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sec" id="dReemp">Reemplazar e imprimir nuevo</button><button class="btn rojo" id="dAnular">Anular</button></div>
      <div class="msg" id="dMsg"></div>` : ''}
      <h3 style="margin-top:20px">Intentos rechazados</h3>
      ${tablaEscaneos(r.rechazos)}`;
    if (!puedeEmitir) return;
    $('dWord').onclick = () => wordEvento(id);
    $('dAnular').onclick = async () => {
      const s = $('dSerie').value.trim(); if (!s) return;
      if (!confirm(`¿Anular el pase ${s.toUpperCase()}? Ya no podrá ingresar.`)) return;
      try { await API.rpc('anular_pase', { p_serial: s, p_motivo: $('dMotivo').value }); toast('Pase anulado'); sucio = true; abrir() } catch (e) { $('dMsg').className = 'msg err'; $('dMsg').textContent = errMsg(e) }
    };
    $('dReemp').onclick = async () => {
      const s = $('dSerie').value.trim(); if (!s) return;
      if (!confirm(`Se anulará ${s.toUpperCase()} y se emitirá un pase nuevo para el mismo palco. ¿Continuar?`)) return;
      try {
        const [n] = await API.rpc('reemplazar_pase', { p_serial: s, p_motivo: $('dMotivo').value });
        const ev = await API.evento(id);
        const blob = await Pases.word(datosEvento(ev), [n]);
        Pases.descargar(blob, `Pase_reemplazo_${n.serial}.docx`);
        toast(`Nuevo pase ${n.serial} (anulado ${n.anulado})`); sucio = true; abrir();
      } catch (e) { $('dMsg').className = 'msg err'; $('dMsg').textContent = errMsg(e) }
    };
  }
  const datosEvento = ev => ({ evento: ev.nombre, fecha: Pases.fmtFecha(ev.fecha), hora: Pases.fmtHora(ev.hora), lugar: ev.lugar, puerta: ev.puerta, beneficiario: ev.beneficiario, qrpos: CFG.qr_posicion || 'frente' });
  async function wordEvento(id) {
    $('dWord').disabled = true; $('dBar').classList.remove('hide');
    try {
      const [ev, todos] = await Promise.all([API.evento(id), API.rpc('pases_evento', { p_evento: id })]);
      const val = todos.filter(p => p.estado === 'valido');
      const blob = await Pases.word(datosEvento(ev), val, f => $('dBar').firstElementChild.style.width = (f * 100) + '%');
      Pases.descargar(blob, `Pases_${Pases.slug(ev.nombre)}_${ev.fecha.replace(/-/g, '')}.docx`);
    } catch (e) { toast(errMsg(e), 1) }
    $('dWord').disabled = false; $('dBar').classList.add('hide');
  }
  function tablaEscaneos(rows) {
    if (!rows.length) return '<p class="hint">Ninguno.</p>';
    return `<div style="max-height:320px;overflow:auto"><table><thead><tr><th>Hora</th><th>Resultado</th><th>Serie</th><th>Controlador</th></tr></thead><tbody>${rows.map(s => { const [t, c] = RES[s.resultado] || [s.resultado, 'warn']; return `<tr><td>${hora(s.en)}</td><td class="res-${c}">${t}${s.detalle ? `<br><span class="hint">${esc(s.detalle)}</span>` : ''}</td><td>${esc(s.serial || '—')}</td><td>${esc(s.usuario || '')}</td></tr>` }).join('')}</tbody></table></div>`;
  }
  return { abrir, invalidar() { sucio = true }, tablaEscaneos, RES };
})();

// ---------------------------------------------------------------- PANEL EN VIVO
const Panel = (() => {
  let tmr = null, evs = [];
  async function abrir() {
    try { evs = await API.rpc('lista_eventos', {}) } catch (e) { return toast(errMsg(e), 1) }
    const h = hoyISO(), prev = $('pEvento').value;
    $('pEvento').innerHTML = evs.length ? evs.map(e => `<option value="${e.id}">${e.fecha === h ? 'HOY · ' : ''}${esc(e.nombre)} — ${esc(e.fecha)} ${esc(e.hora)}</option>`).join('') : '<option value="">Sin eventos</option>';
    const deHoy = evs.find(e => e.fecha === h);
    $('pEvento').value = prev && evs.some(e => String(e.id) === prev) ? prev : deHoy ? deHoy.id : (evs[0] || {}).id || '';
    $('pEvento').onchange = cargar; cargar(); parar(); tmr = setInterval(cargar, 5000);
  }
  async function cargar() {
    const id = +$('pEvento').value; if (!id) { $('pPalcos').innerHTML = '<p class="hint">No hay eventos.</p>'; return }
    let r; try { r = await API.rpc('resumen_evento', { p_evento: id }) } catch (e) { $('pAct').textContent = errMsg(e); return }
    const t = r.palcos.reduce((a, p) => (a.e += p.emitidos, a.a += p.adentro, a.c += p.cupo, a), { e: 0, a: 0, c: 0 });
    const falsos = r.rechazos.filter(x => ['falso', 'invalido'].includes(x.resultado)).length, usados = r.rechazos.filter(x => x.resultado === 'usado').length;
    $('pKpis').innerHTML = `<div class="kpi"><b>${t.a}</b><span>personas adentro</span></div><div class="kpi"><b>${t.e}</b><span>pases válidos</span></div><div class="kpi"><b>${Math.max(0, t.e - t.a)}</b><span>por llegar</span></div><div class="kpi r"><b>${falsos}</b><span>pases falsos</span></div><div class="kpi r"><b>${usados}</b><span>copias / repetidos</span></div>`;
    $('pPalcos').innerHTML = r.palcos.map(p => `<div class="pc${p.adentro >= p.emitidos && p.emitidos ? ' lleno' : ''}"><b>${esc(p.nombre)}</b><div class="n">${p.adentro}<small> / ${p.emitidos}</small></div><div class="s">adentro · cupo ${p.cupo}</div><div class="bar" style="margin-top:6px"><i style="width:${p.emitidos ? 100 * p.adentro / p.emitidos : 0}%"></i></div></div>`).join('') || '<p class="hint">Este evento no tiene pases.</p>';
    $('pRech').innerHTML = Eventos.tablaEscaneos(r.rechazos);
    $('pUlt').innerHTML = r.ultimos.length ? `<div style="max-height:320px;overflow:auto"><table><tbody>${r.ultimos.map(u => { const [tx, c] = Eventos.RES[u.resultado]; return `<tr><td>${hora(u.en)}</td><td class="res-${c}">${tx}</td><td>${esc(u.palco || '')}</td><td class="hint">${esc(u.serial)}</td></tr>` }).join('')}</tbody></table></div>` : '<p class="hint">Aún no ingresa nadie.</p>';
    $('pAct').textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' · se actualiza solo';
  }
  function parar() { if (tmr) clearInterval(tmr); tmr = null }
  return { abrir, parar };
})();

// ---------------------------------------------------------------- PUERTA (escáner)
const Puerta = (() => {
  let stream = null, raf = 0, pausa = false, ultimo = '', ultimoT = 0, modo = 'ingreso', det = null, ctxA = null, ocupado = false;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });

  function abrir() {
    const reing = CFG.permitir_reingreso === 'true';
    $('qModo').classList.toggle('hide', !reing); if (!reing) modo = 'ingreso';
    $('qModo').onclick = e => { const b = e.target.closest('button'); if (!b) return; modo = b.dataset.m; $('qModo').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('qInfo').textContent = modo === 'salida' ? 'Modo SALIDA: escanea el pase de quien sale' : 'Apunta al código QR del pase' };
    $('qIniciar').onclick = iniciarCam;
    $('qFoto').onchange = leerFoto;
    $('qRes').onclick = cerrarRes;
    $('qMini').textContent = YO.nombre + ' · ' + new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · versión ' + VERSION_APP;
    try { if (sessionStorage.getItem('tmc_cam') === '1') iniciarCam() } catch (e) {}
  }
  async function iniciarCam() {
    sonido(0); // desbloquea el audio con el toque del usuario
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }) }
    catch (e) { toast('No se pudo abrir la cámara. Revisa el permiso de cámara o usa “Leer desde una foto”.', 1); return }
    try { sessionStorage.setItem('tmc_cam', '1') } catch (e) {}
    const v = $('qVid'); v.srcObject = stream; await v.play();
    prepararLuz();
    $('qStart').classList.add('hide'); $('qMarco').classList.remove('hide'); $('qInfo').classList.remove('hide');
    if ('BarcodeDetector' in window) { try { det = new BarcodeDetector({ formats: ['qr_code'] }) } catch (e) { det = null } }
    bucle();
  }
  let ultLectura = 0;
  async function bucle() {
    if (!stream) return;
    raf = requestAnimationFrame(bucle);
    const v = $('qVid'), ahora = performance.now();
    if (pausa || ocupado || !v.videoWidth || ahora - ultLectura < 120) return;
    ultLectura = ahora; ocupado = true;
    try {
      let txt = null;
      if (det) { const r = await det.detect(v); if (r.length) txt = r[0].rawValue }
      else {
        const w = Math.min(640, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth); cv.width = w; cv.height = h; cx.drawImage(v, 0, 0, w, h);
        const r = jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' }); if (r) txt = r.data;
      }
      if (txt) await procesar(txt);
    } catch (e) {}
    ocupado = false;
  }
  let luz = false;
  function pista() { return stream && stream.getVideoTracks()[0] }
  async function ponerLuz(on) {
    const t = pista(); if (!t) return false;
    try { await t.applyConstraints({ advanced: [{ torch: on }] }); luz = on; } catch (e) { return false }
    $('qLuz').textContent = luz ? '🔦 Apagar linterna' : '🔦 Encender linterna';
    $('qLuz').classList.toggle('sec', !luz);
    try { localStorage.setItem('tmc_luz', luz ? '1' : '0') } catch (e) {}
    return true;
  }
  function prepararLuz() {
    const t = pista(); let cap = {};
    try { cap = t && t.getCapabilities ? t.getCapabilities() : {} } catch (e) {}
    const tiene = !!cap.torch;
    $('qLuz').classList.toggle('hide', !tiene); $('qLuzNo').classList.toggle('hide', tiene);
    $('qLuz').onclick = async () => { if (!(await ponerLuz(!luz))) toast('No se pudo encender la linterna en este celular', 1) };
    luz = false;
    try { if (tiene && localStorage.getItem('tmc_luz') === '1') ponerLuz(true) } catch (e) {}
  }
  function detener() { luz = false; $('qLuz').classList.add('hide'); $('qLuzNo').classList.add('hide'); if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null } cancelAnimationFrame(raf); $('qStart').classList.remove('hide'); $('qMarco').classList.add('hide'); $('qInfo').classList.add('hide') }

  async function procesar(txt) {
    if (txt === ultimo && Date.now() - ultimoT < 5000) return;
    ultimo = txt; ultimoT = Date.now(); pausa = true;
    if (modo === 'salida') {
      const serie = (txt.split('|')[1] || '').toUpperCase();
      try { await API.rpc('registrar_salida', { p_serial: serie }); mostrar('warn', '↩', 'SALIDA REGISTRADA', '', `Serie ${serie}<br>Puede volver a ingresar una vez.`) }
      catch (e) { mostrar('bad', '✕', 'NO SE REGISTRÓ', '', esc(errMsg(e))) }
      return;
    }
    let r;
    try { r = await API.rpc('validar_pase', { p_codigo: txt }) }
    catch (e) {
      if (errMsg(e).startsWith('Sin conexión')) return mostrar('warn', '⚠', 'SIN CONEXIÓN', '', 'No se pudo verificar. Revisa el wifi o los datos y vuelve a escanear.');
      return mostrar('bad', '✕', 'ERROR', '', esc(errMsg(e)));
    }
    const ocup = r.palco ? `<br>${r.adentro} de ${r.cupo} personas en el palco` : '';
    switch (r.resultado) {
      case 'ok': return mostrar('ok', '✓', 'PASE VÁLIDO', r.palco, `Puede ingresar${ocup}<br><span style="opacity:.8">${esc(r.serial)}</span>`);
      case 'reingreso': return mostrar('ok', '✓', 'REINGRESO', r.palco, `Vuelve del intermedio${ocup}`);
      case 'usado': return mostrar('bad', '✕', 'YA FUE USADO', r.palco, `Este pase ya ingresó: ${esc(r.detalle || '')}<br>Puede ser una COPIA. Avise al supervisor.<br><span style="opacity:.8">${esc(r.serial)}</span>`);
      case 'anulado': return mostrar('bad', '✕', 'PASE ANULADO', r.palco, `${esc(r.detalle || 'Pase dado de baja')}<br>No permitir el ingreso.`);
      case 'otra_fecha': return mostrar('warn', '!', 'NO ES PARA HOY', r.palco, `Pase de “${esc(r.evento)}”<br>${esc(Pases.fmtFecha(r.fecha))} · ${esc(Pases.fmtHora(r.hora))}`);
      case 'falso': return mostrar('bad', '✕', 'PASE FALSO', '', 'La firma no es válida. NO permitir el ingreso.<br>Avise al supervisor.');
      default: return mostrar('bad', '✕', 'NO ES UN PASE', '', 'Este código no pertenece al Teatro.');
    }
  }
  let tCerrar;
  function mostrar(tipo, ico, t1, palco, t2) {
    const el = $('qRes'); el.className = 'res ' + tipo;
    el.innerHTML = `<div class="ico">${ico}</div><div class="t1">${t1}</div>${palco ? `<div class="palco">${esc(palco)}</div>` : ''}<div class="t2">${t2}</div><div class="t3">Toca la pantalla para seguir escaneando</div>`;
    sonido(tipo === 'ok' ? 1 : tipo === 'warn' ? 2 : 3);
    if (navigator.vibrate) navigator.vibrate(tipo === 'ok' ? 90 : [250, 120, 250, 120, 250]);
    clearTimeout(tCerrar); tCerrar = setTimeout(cerrarRes, tipo === 'ok' ? 2500 : 6000);
  }
  function cerrarRes() { clearTimeout(tCerrar); $('qRes').className = 'res hide'; pausa = false }
  function sonido(t) {
    try {
      ctxA = ctxA || new (window.AudioContext || window.webkitAudioContext)(); if (!t) return;
      const notas = t === 1 ? [[880, .09], [1320, .14]] : t === 2 ? [[520, .25]] : [[220, .22], [160, .35]];
      let at = ctxA.currentTime;
      for (const [f, d] of notas) { const o = ctxA.createOscillator(), g = ctxA.createGain(); o.type = t === 3 ? 'square' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.25, at); g.gain.exponentialRampToValueAtTime(.001, at + d); o.connect(g).connect(ctxA.destination); o.start(at); o.stop(at + d); at += d }
    } catch (e) {}
  }
  function leerFoto(e) {
    const f = e.target.files[0]; if (!f) return; const img = new Image();
    img.onload = () => { const s = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); const r = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height); ultimo = ''; if (r) procesar(r.data); else mostrar('warn', '?', 'NO SE LEYÓ', '', 'No se encontró un QR en la foto. Acércate más y vuelve a intentar.'); e.target.value = '' };
    img.src = URL.createObjectURL(f);
  }
  return { abrir, detener, procesar };
})();

// ---------------------------------------------------------------- AJUSTES
const Ajustes = (() => {
  async function abrir() {
    try {
      const us = await API.rpc('lista_usuarios', {});
      $('aUsers').innerHTML = us.map(u => `<tr data-id="${u.id}"><td><input value="${esc(u.nombre)}" data-f="nombre"></td><td style="font-size:12.5px">${esc(u.correo || '')}</td><td><select data-f="rol">${['pendiente', 'emisor', 'control', 'admin'].map(r => `<option value="${r}"${r === u.rol ? ' selected' : ''}>${ROLES[r]}</option>`).join('')}</select></td><td class="num"><input type="checkbox" data-f="activo"${u.activo ? ' checked' : ''}></td><td><button class="btn sm">Guardar</button></td></tr>`).join('');
      document.querySelectorAll('#aUsers tr').forEach(tr => tr.querySelector('button').onclick = async () => {
        const g = f => tr.querySelector(`[data-f=${f}]`);
        try { await API.rpc('actualizar_usuario', { p_id: tr.dataset.id, p_nombre: g('nombre').value, p_rol: g('rol').value, p_activo: g('activo').checked }); toast('Usuario actualizado') } catch (e) { toast(errMsg(e), 1) }
      });
    } catch (e) { toast(errMsg(e), 1) }
    pintarPalcos();
    $('cPref').value = CFG.prefijo_serie || ''; $('cQr').value = CFG.qr_posicion || 'frente'; $('cLugar').value = CFG.lugar || ''; $('cPuerta').value = CFG.puerta || ''; $('cBenef').value = CFG.beneficiario || ''; $('cReing').checked = CFG.permitir_reingreso === 'true';
    $('cGuardar').onclick = async () => {
      const v = { prefijo_serie: $('cPref').value.trim().toUpperCase(), qr_posicion: $('cQr').value, lugar: $('cLugar').value, puerta: $('cPuerta').value, beneficiario: $('cBenef').value, permitir_reingreso: $('cReing').checked ? 'true' : 'false' };
      try { for (const [k, val] of Object.entries(v)) await API.rpc('guardar_config', { p_clave: k, p_valor: val }); CFG = await API.config(); Emitir.recargar(); toast('Configuración guardada') } catch (e) { toast(errMsg(e), 1) }
    };
    $('aNuevoPalco').onclick = () => { PALCOS.push({ id: null, nombre: 'PALCO NUEVO', codigo: 'NUEVO', cupo: 10, orden: PALCOS.length + 1, activo: true }); pintarPalcos() };
    $('aReset').onclick = () => { if (confirm('¿Borrar todos los eventos, pases y usuarios de prueba?')) { Demo.reiniciar(); location.reload() } };
  }
  function pintarPalcos() {
    $('aPalcos').innerHTML = PALCOS.map((p, i) => `<tr data-i="${i}"><td><input value="${esc(p.nombre)}" data-f="nombre"></td><td><input value="${esc(p.codigo)}" data-f="codigo" style="width:100px"></td><td class="num"><input type="number" min="0" value="${p.cupo}" data-f="cupo" style="width:70px;text-align:center"></td><td class="num"><input type="number" value="${p.orden}" data-f="orden" style="width:60px;text-align:center"></td><td class="num"><input type="checkbox" data-f="activo"${p.activo ? ' checked' : ''}></td><td><button class="btn sm">Guardar</button></td></tr>`).join('');
    document.querySelectorAll('#aPalcos tr').forEach(tr => tr.querySelector('button').onclick = async () => {
      const p = PALCOS[+tr.dataset.i], g = f => tr.querySelector(`[data-f=${f}]`);
      try { await API.rpc('guardar_palco', { p_id: p.id, p_nombre: g('nombre').value, p_codigo: g('codigo').value, p_cupo: +g('cupo').value, p_orden: +g('orden').value, p_activo: g('activo').checked }); PALCOS = await API.palcos(); Emitir.recargar(); pintarPalcos(); toast('Palco guardado') } catch (e) { toast(errMsg(e), 1) }
    });
  }
  return { abrir };
})();

const VERSION_APP = '1.3';
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { r.update(); setInterval(() => r.update(), 30 * 60 * 1000) }).catch(() => {});
  // Cuando llega una versión nueva, recargar una sola vez para mostrarla
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !sessionStorage.getItem('tmc_recargado')) { sessionStorage.setItem('tmc_recargado', '1'); location.reload() } });
}
iniciar();
