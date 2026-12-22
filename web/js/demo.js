// =====================================================================
//  MODO DEMO: imita la base de datos de Supabase dentro del navegador.
//  Sirve para probar y mostrar el sistema sin crear cuentas.
//  Las reglas son las mismas que en supabase/schema.sql.
// =====================================================================
window.Demo = (() => {
  const KEY = 'tmc_demo_db_v1', SES = 'tmc_demo_sesion';
  const enc = new TextEncoder();
  const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  const ahora = () => new Date().toISOString();

  function nuevo() {
    const rnd = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    return {
      secreto: rnd, seq: 0, sigId: { evento: 0, pase: 0, esc: 0 },
      perfiles: [
        { id: 'u1', nombre: 'Gerente (demo)', correo: 'gerente@demo', clave: 'demo1234', rol: 'admin', activo: true },
        { id: 'u2', nombre: 'Encargada de impresión (demo)', correo: 'impresion@demo', clave: 'demo1234', rol: 'emisor', activo: true },
        { id: 'u3', nombre: 'Control 1 (demo)', correo: 'control1@demo', clave: 'demo1234', rol: 'control', activo: true },
        { id: 'u4', nombre: 'Control 2 (demo)', correo: 'control2@demo', clave: 'demo1234', rol: 'control', activo: true }
      ],
      config: { prefijo_serie: 'TMC-COR', permitir_reingreso: 'false', lugar: 'Teatro Municipal del Cusco', puerta: 'Ingreso principal / cafetín', beneficiario: 'Invitado(a)', qr_posicion: 'frente' },
      palcos: [
        { id: 1, nombre: 'PALCO ALCALDIA', codigo: 'ALCALDIA', cupo: 11, orden: 1, activo: true },
        { id: 2, nombre: 'PALCO A-1', codigo: 'A1', cupo: 13, orden: 2, activo: true },
        { id: 3, nombre: 'PALCO A-2', codigo: 'A2', cupo: 11, orden: 3, activo: true },
        { id: 4, nombre: 'PALCO B-1', codigo: 'B1', cupo: 11, orden: 4, activo: true },
        { id: 5, nombre: 'PALCO B-2', codigo: 'B2', cupo: 11, orden: 5, activo: true },
        { id: 6, nombre: 'PALCO B-3', codigo: 'B3', cupo: 11, orden: 6, activo: true }
      ],
      eventos: [], pases: [], escaneos: []
    };
  }
  let db;
  function load() { try { db = JSON.parse(localStorage.getItem(KEY)) } catch (e) { db = null } if (!db) { db = nuevo(); save() } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch (e) {} }
  load();

  let yo = null;
  try { const s = localStorage.getItem(SES); if (s) yo = db.perfiles.find(p => p.id === s) || null } catch (e) {}
  const err = m => { throw new Error(m) };
  function exigir(roles) { if (!yo || !yo.activo || !roles.includes(yo.rol)) err('No tiene permiso para esta acción') }

  async function firmar(serial) {
    const k = await crypto.subtle.importKey('raw', enc.encode(db.secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(serial)));
    return Array.from(s.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  async function nuevoPase(ev, pal, k, reemplaza) {
    const n = ++db.seq;
    const serial = `${db.config.prefijo_serie}-${ev.fecha.slice(0, 4)}-${String(n).padStart(5, '0')}`;
    const p = { id: ++db.sigId.pase, evento_id: ev.id, palco_id: pal.id, numero: n, serial, k, firma: await firmar(serial), estado: 'valido',
      emitido_por: yo.id, emitido_en: ahora(), reemplaza_a: reemplaza || null };
    db.pases.push(p); return p;
  }
  const fila = (p, pal) => ({ evento_id: p.evento_id, serial: p.serial, palco_id: pal.id, palco_nombre: pal.nombre, palco_codigo: pal.codigo, k: p.k, qr: `TMC2|${p.serial}|${p.firma}` });
  const nom = id => (db.perfiles.find(x => x.id === id) || {}).nombre;
  const hhmm = iso => new Date(iso).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' });
  const log = (o) => db.escaneos.push({ id: ++db.sigId.esc, en: ahora(), usuario: yo.id, ...o });
  const adentro = p => p.estado === 'valido' && p.ingreso_en && (!p.salida_en || p.reingreso_en);

  const F = {
    async mi_perfil() { return yo && { id: yo.id, nombre: yo.nombre, correo: yo.correo, rol: yo.rol, activo: yo.activo } },

    async emitir_pases(a) {
      exigir(['admin', 'emisor']);
      if (!a.p_nombre || !a.p_nombre.trim()) err('Falta el nombre del evento');
      if (a.p_fecha < hoy()) err('La fecha del evento ya pasó');
      for (const it of a.p_cantidades) {
        const pal = db.palcos.find(p => p.id === it.palco_id && p.activo); if (!pal) err('Palco no válido');
        if (it.cantidad > pal.cupo) err(`${pal.nombre} admite como máximo ${pal.cupo} pases (pidió ${it.cantidad})`);
      }
      const ev = { id: ++db.sigId.evento, nombre: a.p_nombre.trim(), fecha: a.p_fecha, hora: a.p_hora.slice(0, 5), lugar: a.p_lugar, puerta: a.p_puerta, beneficiario: a.p_beneficiario, creado_por: yo.id, creado_en: ahora() };
      db.eventos.push(ev); const out = [];
      for (const it of a.p_cantidades) {
        const pal = db.palcos.find(p => p.id === it.palco_id);
        for (let i = 1; i <= it.cantidad; i++) out.push(fila(await nuevoPase(ev, pal, i), pal));
      }
      save(); return out;
    },

    async pases_evento(a) {
      exigir(['admin', 'emisor']);
      return db.pases.filter(p => p.evento_id === a.p_evento)
        .map(p => { const pal = db.palcos.find(x => x.id === p.palco_id); return { ...fila(p, pal), estado: p.estado, ingreso_en: p.ingreso_en || null, _o: pal.orden } })
        .sort((x, y) => x._o - y._o || x.k - y.k || x.serial.localeCompare(y.serial));
    },

    async anular_pase(a) {
      exigir(['admin', 'emisor']);
      const p = db.pases.find(x => x.serial === a.p_serial.trim().toUpperCase() && x.estado === 'valido');
      if (!p) err(`No existe un pase válido con la serie ${a.p_serial}`);
      Object.assign(p, { estado: 'anulado', anulado_por: yo.id, anulado_en: ahora(), motivo: (a.p_motivo || '').trim() || null });
      save(); return { serial: p.serial, estado: p.estado };
    },

    async reemplazar_pase(a) {
      exigir(['admin', 'emisor']);
      const v = db.pases.find(x => x.serial === a.p_serial.trim().toUpperCase() && x.estado === 'valido' && !x.ingreso_en);
      if (!v) err(`No se puede reemplazar: la serie ${a.p_serial} no existe, ya está anulada o ya ingresó`);
      Object.assign(v, { estado: 'anulado', anulado_por: yo.id, anulado_en: ahora(), motivo: (a.p_motivo || '').trim() || 'Reemplazado' });
      const ev = db.eventos.find(e => e.id === v.evento_id), pal = db.palcos.find(p => p.id === v.palco_id);
      const r = await nuevoPase(ev, pal, v.k, v.id); save();
      return [{ ...fila(r, pal), anulado: v.serial }];
    },

    async validar_pase(a) {
      exigir(['admin', 'control']);
      const partes = String(a.p_codigo || '').trim().split('|');
      if (partes.length !== 3 || partes[0] !== 'TMC2') { log({ codigo: String(a.p_codigo).slice(0, 200), resultado: 'invalido' }); save(); return { resultado: 'invalido' } }
      const serial = partes[1].toUpperCase(), firma = partes[2].toUpperCase();
      const p = db.pases.find(x => x.serial === serial);
      if (firma !== await firmar(serial) || !p) { log({ codigo: a.p_codigo, serial, resultado: 'falso' }); save(); return { resultado: 'falso', serial } }
      const ev = db.eventos.find(e => e.id === p.evento_id), pal = db.palcos.find(x => x.id === p.palco_id);
      const reing = db.config.permitir_reingreso === 'true';
      let res, det = null;
      if (p.estado === 'anulado') { res = 'anulado'; det = p.motivo }
      else if (ev.fecha !== hoy()) res = 'otra_fecha';
      else if (!p.ingreso_en) { p.ingreso_en = ahora(); p.ingreso_por = yo.id; res = 'ok' }
      else if (reing && p.salida_en && !p.reingreso_en) { p.reingreso_en = ahora(); p.reingreso_por = yo.id; res = 'reingreso' }
      else { res = 'usado'; const t = p.reingreso_en || p.ingreso_en; det = hhmm(t) + ' · ' + nom(p.reingreso_en ? p.reingreso_por : p.ingreso_por) }
      const n = db.pases.filter(x => x.evento_id === p.evento_id && x.palco_id === p.palco_id && adentro(x)).length;
      log({ codigo: a.p_codigo, serial, evento_id: ev.id, resultado: res, detalle: det }); save();
      return { resultado: res, detalle: det, serial, palco: pal.nombre, palco_codigo: pal.codigo, cupo: pal.cupo, adentro: n, evento: ev.nombre, fecha: ev.fecha, hora: ev.hora, reingreso_permitido: reing };
    },

    async registrar_salida(a) {
      exigir(['admin', 'control']);
      if (db.config.permitir_reingreso !== 'true') err('El reingreso no está habilitado');
      const p = db.pases.find(x => x.serial === a.p_serial.trim().toUpperCase() && x.estado === 'valido' && x.ingreso_en && !x.salida_en);
      if (!p) err('Ese pase no está adentro o ya registró su salida');
      p.salida_en = ahora(); log({ serial: p.serial, evento_id: p.evento_id, resultado: 'salida' }); save();
      return { serial: p.serial, salida_en: p.salida_en };
    },

    async lista_eventos() {
      exigir(['admin', 'emisor', 'control']);
      return db.eventos.map(e => {
        const ps = db.pases.filter(p => p.evento_id === e.id);
        return { id: e.id, nombre: e.nombre, fecha: e.fecha, hora: e.hora, emitidos: ps.filter(p => p.estado === 'valido').length, anulados: ps.filter(p => p.estado === 'anulado').length, ingresados: ps.filter(p => p.estado === 'valido' && p.ingreso_en).length };
      }).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora) || b.id - a.id);
    },

    async resumen_evento(a) {
      exigir(['admin', 'emisor', 'control']);
      const ev = db.eventos.find(e => e.id === a.p_evento); if (!ev) err('Evento no encontrado');
      const palcos = db.palcos.map(pa => {
        const ps = db.pases.filter(p => p.evento_id === ev.id && p.palco_id === pa.id);
        return { nombre: pa.nombre, codigo: pa.codigo, orden: pa.orden, cupo: pa.cupo, emitidos: ps.filter(p => p.estado === 'valido').length, anulados: ps.filter(p => p.estado === 'anulado').length, ingresaron: ps.filter(p => p.estado === 'valido' && p.ingreso_en).length, adentro: ps.filter(adentro).length, _n: ps.length };
      }).filter(p => p._n > 0).sort((x, y) => x.orden - y.orden);
      const dia = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date(iso));
      const rech = db.escaneos.filter(s => ['falso', 'invalido', 'usado', 'anulado', 'otra_fecha'].includes(s.resultado) && (s.evento_id === ev.id || (!s.evento_id && dia(s.en) === ev.fecha)))
        .slice(-100).reverse().map(s => ({ en: s.en, serial: s.serial || null, resultado: s.resultado, detalle: s.detalle || null, usuario: nom(s.usuario) }));
      const ult = db.escaneos.filter(s => s.evento_id === ev.id && ['ok', 'reingreso', 'salida'].includes(s.resultado)).slice(-30).reverse()
        .map(s => { const p = db.pases.find(x => x.serial === s.serial); return { en: s.en, serial: s.serial, resultado: s.resultado, usuario: nom(s.usuario), palco: p ? db.palcos.find(x => x.id === p.palco_id).nombre : null } });
      return { evento: { id: ev.id, nombre: ev.nombre, fecha: ev.fecha, hora: ev.hora }, palcos, rechazos: rech, ultimos: ult };
    },

    async lista_usuarios() { exigir(['admin']); return db.perfiles.map(({ clave, ...p }) => p) },
    async actualizar_usuario(a) {
      exigir(['admin']);
      if (a.p_id === yo.id && (a.p_rol !== 'admin' || !a.p_activo)) err('No puede quitarse a sí mismo el rol de administrador');
      const p = db.perfiles.find(x => x.id === a.p_id); if (p) Object.assign(p, { nombre: (a.p_nombre || '').trim() || p.nombre, rol: a.p_rol, activo: a.p_activo }); save();
    },
    async guardar_palco(a) {
      exigir(['admin']);
      const v = { nombre: a.p_nombre.trim().toUpperCase(), codigo: a.p_codigo.trim().toUpperCase(), cupo: a.p_cupo, orden: a.p_orden, activo: a.p_activo };
      if (a.p_id == null) db.palcos.push({ id: Math.max(0, ...db.palcos.map(p => p.id)) + 1, ...v });
      else Object.assign(db.palcos.find(p => p.id === a.p_id), v);
      save();
    },
    async guardar_config(a) { exigir(['admin']); if (!(a.p_clave in db.config)) err('Configuración desconocida'); db.config[a.p_clave] = a.p_valor; save() }
  };

  return {
    rpc: (fn, args) => { if (!F[fn]) throw new Error('Función desconocida ' + fn); return F[fn](args || {}) },
    async login(correo, clave) {
      const p = db.perfiles.find(x => x.correo === correo.trim().toLowerCase() && x.clave === clave);
      if (!p) throw new Error('Correo o contraseña incorrectos');
      yo = p; try { localStorage.setItem(SES, p.id) } catch (e) {}
    },
    async registrar(correo, clave, nombre) {
      if (db.perfiles.some(p => p.correo === correo.trim().toLowerCase())) throw new Error('Ese correo ya está registrado');
      db.perfiles.push({ id: 'u' + Date.now(), nombre: nombre || correo, correo: correo.trim().toLowerCase(), clave, rol: 'pendiente', activo: false }); save();
    },
    async logout() { yo = null; try { localStorage.removeItem(SES) } catch (e) {} },
    async tabla(t) { if (!yo || !yo.activo) return []; return t === 'palcos' ? [...db.palcos].sort((a, b) => a.orden - b.orden) : t === 'config' ? Object.entries(db.config).map(([clave, valor]) => ({ clave, valor })) : t === 'eventos' ? db.eventos : [] },
    reiniciar() { db = nuevo(); save(); yo = null; try { localStorage.removeItem(SES) } catch (e) {} }
  };
})();
