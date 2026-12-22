// Capa única de acceso a datos: Supabase real o modo demo.
window.API = (() => {
  const DEMO = !(window.CONFIG && CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
  let sb = null;
  if (!DEMO) sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

  function limpiar(msg) {
    if (!msg) return 'Error desconocido';
    if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'SIN_CONEXION';
    if (/Invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos';
    if (/Email not confirmed/i.test(msg)) return 'Falta confirmar el correo (revise su bandeja de entrada)';
    return msg;
  }

  async function rpc(fn, args) {
    if (DEMO) return Demo.rpc(fn, args);
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw new Error(limpiar(error.message));
    return data;
  }

  return {
    DEMO, rpc,
    async login(correo, clave) {
      if (DEMO) return Demo.login(correo, clave);
      const { error } = await sb.auth.signInWithPassword({ email: correo.trim(), password: clave });
      if (error) throw new Error(limpiar(error.message));
    },
    async registrar(correo, clave, nombre) {
      if (DEMO) return Demo.registrar(correo, clave, nombre);
      const { error } = await sb.auth.signUp({ email: correo.trim(), password: clave, options: { data: { nombre } } });
      if (error) throw new Error(limpiar(error.message));
    },
    async logout() { if (DEMO) return Demo.logout(); await sb.auth.signOut() },
    async perfil() { try { return await rpc('mi_perfil') } catch (e) { return null } },
    async palcos() {
      if (DEMO) return Demo.tabla('palcos');
      const { data, error } = await sb.from('palcos').select('*').order('orden');
      if (error) throw new Error(limpiar(error.message)); return data;
    },
    async evento(id) {
      if (DEMO) return (await Demo.tabla('eventos')).find(e => e.id === id);
      const { data, error } = await sb.from('eventos').select('*').eq('id', id).single();
      if (error) throw new Error(limpiar(error.message)); return { ...data, hora: String(data.hora).slice(0, 5) };
    },
    async config() {
      const rows = DEMO ? await Demo.tabla('config') : (await sb.from('config').select('*')).data || [];
      return Object.fromEntries(rows.map(r => [r.clave, r.valor]));
    }
  };
})();
