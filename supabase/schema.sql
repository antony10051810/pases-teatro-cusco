-- =====================================================================
--  SISTEMA DE PASES DE PALCO · TEATRO MUNICIPAL DEL CUSCO
--  Base de datos para Supabase (PostgreSQL)
--  Ejecutar completo una sola vez en: Supabase > SQL Editor > New query
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Esquema privado: NO se expone por la API. Aquí vive la clave de firma.
create schema if not exists privado;
revoke all on schema privado from public;

create table if not exists privado.secreto (
  id    int primary key default 1 check (id = 1),
  clave text not null
);
-- La clave se genera sola, al azar. Nadie necesita conocerla.
insert into privado.secreto (id, clave)
values (1, encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
--  TABLAS
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  id        uuid primary key references auth.users(id) on delete cascade,
  nombre    text not null default '',
  correo    text,
  rol       text not null default 'pendiente'
            check (rol in ('pendiente','admin','emisor','control')),
  activo    boolean not null default false,
  creado_en timestamptz not null default now()
);

create table if not exists public.config (
  clave text primary key,
  valor text not null
);
insert into public.config (clave, valor) values
  ('prefijo_serie',      'TMC-COR'),
  ('permitir_reingreso', 'false'),
  ('lugar',              'Teatro Municipal del Cusco'),
  ('puerta',             'Ingreso principal / cafetín'),
  ('beneficiario',       'Invitado(a)'),
  ('qr_posicion',        'frente')
on conflict (clave) do nothing;

create table if not exists public.palcos (
  id      serial primary key,
  nombre  text not null unique,          -- como se imprime: "PALCO A-1"
  codigo  text not null unique,          -- corto: "A1"
  cupo    int  not null check (cupo >= 0),
  orden   int  not null default 0,
  activo  boolean not null default true
);
insert into public.palcos (nombre, codigo, cupo, orden) values
  ('PALCO ALCALDIA','ALCALDIA',11,1),
  ('PALCO A-1','A1',13,2),
  ('PALCO A-2','A2',11,3),
  ('PALCO B-1','B1',11,4),
  ('PALCO B-2','B2',11,5),
  ('PALCO B-3','B3',11,6)
on conflict (nombre) do nothing;

create table if not exists public.eventos (
  id           bigserial primary key,
  nombre       text not null,
  fecha        date not null,
  hora         time not null,
  lugar        text not null,
  puerta       text not null,
  beneficiario text not null,
  creado_por   uuid references public.perfiles(id),
  creado_en    timestamptz not null default now()
);

create sequence if not exists public.serie_numero start 1;

create table if not exists public.pases (
  id            bigserial primary key,
  evento_id     bigint not null references public.eventos(id) on delete cascade,
  palco_id      int    not null references public.palcos(id),
  numero        bigint not null unique,
  serial        text   not null unique,
  k             int    not null,                 -- n.º de pase dentro del palco
  firma         text   not null,
  estado        text   not null default 'valido' check (estado in ('valido','anulado')),
  emitido_por   uuid references public.perfiles(id),
  emitido_en    timestamptz not null default now(),
  anulado_por   uuid references public.perfiles(id),
  anulado_en    timestamptz,
  motivo        text,
  reemplaza_a   bigint references public.pases(id),
  ingreso_en    timestamptz,
  ingreso_por   uuid references public.perfiles(id),
  salida_en     timestamptz,
  reingreso_en  timestamptz,
  reingreso_por uuid references public.perfiles(id)
);
create index if not exists pases_evento_idx on public.pases(evento_id, palco_id);

create table if not exists public.escaneos (
  id        bigserial primary key,
  en        timestamptz not null default now(),
  usuario   uuid references public.perfiles(id),
  codigo    text,
  serial    text,
  evento_id bigint references public.eventos(id) on delete set null,
  resultado text not null,
  detalle   text
);
create index if not exists escaneos_evento_idx on public.escaneos(evento_id, en);

-- ---------------------------------------------------------------------
--  AYUDANTES
-- ---------------------------------------------------------------------
create or replace function privado.rol_actual() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where id = auth.uid() and activo
$$;

create or replace function privado.exigir(roles text[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(privado.rol_actual(), '') <> all(roles) then
    raise exception 'No tiene permiso para esta acción' using errcode = '42501';
  end if;
end $$;

create or replace function privado.firmar(p_serial text) returns text
language sql stable security definer set search_path = public as $$
  select upper(substr(encode(extensions.hmac(p_serial, s.clave, 'sha256'), 'hex'), 1, 16))
  from privado.secreto s where s.id = 1
$$;

create or replace function privado.hoy() returns date
language sql stable as $$ select (now() at time zone 'America/Lima')::date $$;

create or replace function privado.nuevo_pase(p_evento bigint, p_palco int, p_k int, p_fecha date, p_reemplaza bigint default null)
returns public.pases
language plpgsql security definer set search_path = public as $$
declare n bigint; s text; r public.pases;
begin
  n := nextval('public.serie_numero');
  s := (select valor from public.config where clave = 'prefijo_serie')
       || '-' || to_char(p_fecha, 'YYYY') || '-' || lpad(n::text, 5, '0');
  insert into public.pases (evento_id, palco_id, numero, serial, k, firma, emitido_por, reemplaza_a)
  values (p_evento, p_palco, n, s, p_k, privado.firmar(s), auth.uid(), p_reemplaza)
  returning * into r;
  return r;
end $$;

-- Perfil automático al crear un usuario. El PRIMER usuario queda como administrador.
create or replace function privado.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare primero boolean;
begin
  select not exists (select 1 from public.perfiles) into primero;
  insert into public.perfiles (id, correo, nombre, rol, activo)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
          case when primero then 'admin' else 'pendiente' end,
          primero);
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
for each row execute function privado.nuevo_usuario();

-- ---------------------------------------------------------------------
--  FUNCIONES QUE USA LA APP (RPC)
-- ---------------------------------------------------------------------

-- Perfil de quien inició sesión
create or replace function public.mi_perfil() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', id, 'nombre', nombre, 'correo', correo, 'rol', rol, 'activo', activo)
  from public.perfiles where id = auth.uid()
$$;

-- Emitir los pases de un evento. p_cantidades = [{"palco_id":1,"cantidad":11}, ...]
create or replace function public.emitir_pases(
  p_nombre text, p_fecha date, p_hora time,
  p_lugar text, p_puerta text, p_beneficiario text,
  p_cantidades jsonb)
returns table (evento_id bigint, serial text, palco_id int, palco_nombre text, palco_codigo text, k int, qr text)
language plpgsql security definer set search_path = public as $$
declare ev bigint; item jsonb; pal public.palcos; cant int; i int; r public.pases;
begin
  perform privado.exigir(array['admin','emisor']);
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Falta el nombre del evento'; end if;
  if p_fecha < privado.hoy() then raise exception 'La fecha del evento ya pasó'; end if;

  insert into public.eventos (nombre, fecha, hora, lugar, puerta, beneficiario, creado_por)
  values (trim(p_nombre), p_fecha, p_hora, p_lugar, p_puerta, p_beneficiario, auth.uid())
  returning id into ev;

  for item in select * from jsonb_array_elements(p_cantidades) loop
    select * into pal from public.palcos where id = (item->>'palco_id')::int and activo;
    if not found then raise exception 'Palco no válido'; end if;
    cant := coalesce((item->>'cantidad')::int, 0);
    if cant < 0 then raise exception 'Cantidad no válida'; end if;
    if cant > pal.cupo then
      raise exception '% admite como máximo % pases (pidió %)', pal.nombre, pal.cupo, cant;
    end if;
    for i in 1..cant loop
      r := privado.nuevo_pase(ev, pal.id, i, p_fecha);
      evento_id := ev; serial := r.serial; palco_id := pal.id; palco_nombre := pal.nombre;
      palco_codigo := pal.codigo; k := i; qr := 'TMC2|' || r.serial || '|' || r.firma;
      return next;
    end loop;
  end loop;
end $$;

-- Pases válidos de un evento (para volver a imprimir el Word)
create or replace function public.pases_evento(p_evento bigint)
returns table (serial text, palco_id int, palco_nombre text, palco_codigo text, k int, qr text, estado text, ingreso_en timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform privado.exigir(array['admin','emisor']);
  return query
    select p.serial, p.palco_id, pa.nombre, pa.codigo, p.k, 'TMC2|' || p.serial || '|' || p.firma, p.estado, p.ingreso_en
    from public.pases p join public.palcos pa on pa.id = p.palco_id
    where p.evento_id = p_evento
    order by pa.orden, p.k, p.numero;
end $$;

-- Anular un pase (perdido, mal emitido, etc.)
create or replace function public.anular_pase(p_serial text, p_motivo text) returns json
language plpgsql security definer set search_path = public as $$
declare r public.pases;
begin
  perform privado.exigir(array['admin','emisor']);
  update public.pases set estado = 'anulado', anulado_por = auth.uid(), anulado_en = now(),
         motivo = nullif(trim(p_motivo), '')
  where serial = upper(trim(p_serial)) and estado = 'valido'
  returning * into r;
  if not found then raise exception 'No existe un pase válido con la serie %', p_serial; end if;
  return json_build_object('serial', r.serial, 'estado', r.estado);
end $$;

-- Anular un pase y emitir otro igual (mismo evento y palco) con nueva serie
create or replace function public.reemplazar_pase(p_serial text, p_motivo text)
returns table (evento_id bigint, serial text, palco_id int, palco_nombre text, palco_codigo text, k int, qr text, anulado text)
language plpgsql security definer set search_path = public as $$
declare v public.pases; ev public.eventos; pal public.palcos; r public.pases;
begin
  perform privado.exigir(array['admin','emisor']);
  update public.pases set estado = 'anulado', anulado_por = auth.uid(), anulado_en = now(),
         motivo = coalesce(nullif(trim(p_motivo), ''), 'Reemplazado')
  where pases.serial = upper(trim(p_serial)) and estado = 'valido' and ingreso_en is null
  returning * into v;
  if not found then raise exception 'No se puede reemplazar: la serie % no existe, ya está anulada o ya ingresó', p_serial; end if;
  select * into ev from public.eventos e where e.id = v.evento_id;
  select * into pal from public.palcos pa where pa.id = v.palco_id;
  r := privado.nuevo_pase(ev.id, pal.id, v.k, ev.fecha, v.id);
  evento_id := ev.id; serial := r.serial; palco_id := pal.id; palco_nombre := pal.nombre;
  palco_codigo := pal.codigo; k := r.k; qr := 'TMC2|' || r.serial || '|' || r.firma; anulado := v.serial;
  return next;
end $$;

-- VALIDAR EN LA PUERTA. Marca el ingreso en la misma operación (sin carreras entre 2 celulares).
create or replace function public.validar_pase(p_codigo text) returns json
language plpgsql security definer set search_path = public as $$
declare
  partes text[]; v_serial text; v_firma text; p public.pases; ev public.eventos; pal public.palcos;
  res text; det text; quien text; adentro int; reingreso boolean;
begin
  perform privado.exigir(array['admin','control']);
  partes := string_to_array(coalesce(trim(p_codigo), ''), '|');

  if array_length(partes, 1) is distinct from 3 or partes[1] <> 'TMC2' then
    insert into public.escaneos (usuario, codigo, resultado) values (auth.uid(), left(p_codigo, 200), 'invalido');
    return json_build_object('resultado', 'invalido');
  end if;
  v_serial := upper(partes[2]); v_firma := upper(partes[3]);

  if v_firma <> privado.firmar(v_serial) then
    insert into public.escaneos (usuario, codigo, serial, resultado) values (auth.uid(), left(p_codigo, 200), v_serial, 'falso');
    return json_build_object('resultado', 'falso', 'serial', v_serial);
  end if;

  select * into p from public.pases where serial = v_serial for update;
  if not found then
    insert into public.escaneos (usuario, codigo, serial, resultado) values (auth.uid(), left(p_codigo, 200), v_serial, 'falso');
    return json_build_object('resultado', 'falso', 'serial', v_serial);
  end if;
  select * into ev from public.eventos where id = p.evento_id;
  select * into pal from public.palcos where id = p.palco_id;
  reingreso := coalesce((select valor = 'true' from public.config where clave = 'permitir_reingreso'), false);

  if p.estado = 'anulado' then
    res := 'anulado'; det := p.motivo;
  elsif ev.fecha <> privado.hoy() then
    res := 'otra_fecha';
  elsif p.ingreso_en is null then
    update public.pases set ingreso_en = now(), ingreso_por = auth.uid() where id = p.id;
    res := 'ok';
  elsif reingreso and p.salida_en is not null and p.reingreso_en is null then
    update public.pases set reingreso_en = now(), reingreso_por = auth.uid() where id = p.id;
    res := 'reingreso';
  else
    res := 'usado';
    select nombre into quien from public.perfiles
      where id = coalesce(case when p.reingreso_en is not null then p.reingreso_por end, p.ingreso_por);
    det := to_char(coalesce(p.reingreso_en, p.ingreso_en) at time zone 'America/Lima', 'HH12:MI a.m.')
           || coalesce(' · ' || quien, '');
  end if;

  select count(*) into adentro from public.pases x
   where x.evento_id = p.evento_id and x.palco_id = p.palco_id and x.estado = 'valido'
     and x.ingreso_en is not null and (x.salida_en is null or x.reingreso_en is not null);

  insert into public.escaneos (usuario, codigo, serial, evento_id, resultado, detalle)
  values (auth.uid(), left(p_codigo, 200), v_serial, ev.id, res, det);

  return json_build_object(
    'resultado', res, 'detalle', det, 'serial', p.serial,
    'palco', pal.nombre, 'palco_codigo', pal.codigo, 'cupo', pal.cupo, 'adentro', adentro,
    'evento', ev.nombre, 'fecha', ev.fecha, 'hora', to_char(ev.hora, 'HH24:MI'),
    'reingreso_permitido', reingreso);
end $$;

-- Registrar salida (solo si se permite reingreso)
create or replace function public.registrar_salida(p_serial text) returns json
language plpgsql security definer set search_path = public as $$
declare r public.pases;
begin
  perform privado.exigir(array['admin','control']);
  if not coalesce((select valor = 'true' from public.config where clave = 'permitir_reingreso'), false) then
    raise exception 'El reingreso no está habilitado';
  end if;
  update public.pases set salida_en = now()
  where serial = upper(trim(p_serial)) and estado = 'valido' and ingreso_en is not null and salida_en is null
  returning * into r;
  if not found then raise exception 'Ese pase no está adentro o ya registró su salida'; end if;
  insert into public.escaneos (usuario, serial, evento_id, resultado) values (auth.uid(), r.serial, r.evento_id, 'salida');
  return json_build_object('serial', r.serial, 'salida_en', r.salida_en);
end $$;

-- Eventos (lista)
create or replace function public.lista_eventos(p_desde date default null)
returns table (id bigint, nombre text, fecha date, hora text, emitidos bigint, anulados bigint, ingresados bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform privado.exigir(array['admin','emisor','control']);
  return query
    select e.id, e.nombre, e.fecha, to_char(e.hora, 'HH24:MI'),
           count(p.*) filter (where p.estado = 'valido'),
           count(p.*) filter (where p.estado = 'anulado'),
           count(p.*) filter (where p.estado = 'valido' and p.ingreso_en is not null)
    from public.eventos e left join public.pases p on p.evento_id = e.id
    where p_desde is null or e.fecha >= p_desde
    group by e.id order by e.fecha desc, e.hora desc, e.id desc
    limit 200;
end $$;

-- Resumen en vivo de un evento: ocupación por palco + rechazos
create or replace function public.resumen_evento(p_evento bigint) returns json
language plpgsql stable security definer set search_path = public as $$
declare ev public.eventos; palcos json; rech json; ult json;
begin
  perform privado.exigir(array['admin','emisor','control']);
  select * into ev from public.eventos where id = p_evento;
  if not found then raise exception 'Evento no encontrado'; end if;

  select coalesce(json_agg(t order by t.orden), '[]') into palcos from (
    select pa.nombre, pa.codigo, pa.orden, pa.cupo,
      count(p.*) filter (where p.estado = 'valido') as emitidos,
      count(p.*) filter (where p.estado = 'anulado') as anulados,
      count(p.*) filter (where p.estado = 'valido' and p.ingreso_en is not null) as ingresaron,
      count(p.*) filter (where p.estado = 'valido' and p.ingreso_en is not null
                          and (p.salida_en is null or p.reingreso_en is not null)) as adentro
    from public.palcos pa left join public.pases p on p.palco_id = pa.id and p.evento_id = p_evento
    group by pa.id having count(p.*) > 0) t;

  select coalesce(json_agg(t), '[]') into rech from (
    select s.en, s.serial, s.resultado, s.detalle, pf.nombre as usuario
    from public.escaneos s left join public.perfiles pf on pf.id = s.usuario
    where s.resultado in ('falso','invalido','usado','anulado','otra_fecha')
      and (s.evento_id = p_evento
           or (s.evento_id is null and (s.en at time zone 'America/Lima')::date = ev.fecha))
    order by s.en desc limit 100) t;

  select coalesce(json_agg(t), '[]') into ult from (
    select s.en, s.serial, s.resultado, pf.nombre as usuario, pa.nombre as palco
    from public.escaneos s
    left join public.perfiles pf on pf.id = s.usuario
    left join public.pases p on p.serial = s.serial
    left join public.palcos pa on pa.id = p.palco_id
    where s.evento_id = p_evento and s.resultado in ('ok','reingreso','salida')
    order by s.en desc limit 30) t;

  return json_build_object('evento', json_build_object('id', ev.id, 'nombre', ev.nombre, 'fecha', ev.fecha,
           'hora', to_char(ev.hora, 'HH24:MI')),
         'palcos', palcos, 'rechazos', rech, 'ultimos', ult);
end $$;

-- Administración de usuarios
create or replace function public.lista_usuarios()
returns setof public.perfiles
language plpgsql stable security definer set search_path = public as $$
begin
  perform privado.exigir(array['admin']);
  return query select * from public.perfiles order by activo desc, rol, nombre;
end $$;

create or replace function public.actualizar_usuario(p_id uuid, p_nombre text, p_rol text, p_activo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform privado.exigir(array['admin']);
  if p_id = auth.uid() and (p_rol <> 'admin' or not p_activo) then
    raise exception 'No puede quitarse a sí mismo el rol de administrador';
  end if;
  update public.perfiles set nombre = coalesce(nullif(trim(p_nombre), ''), nombre), rol = p_rol, activo = p_activo
  where id = p_id;
end $$;

create or replace function public.guardar_palco(p_id int, p_nombre text, p_codigo text, p_cupo int, p_orden int, p_activo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform privado.exigir(array['admin']);
  if p_id is null then
    insert into public.palcos (nombre, codigo, cupo, orden, activo)
    values (upper(trim(p_nombre)), upper(trim(p_codigo)), p_cupo, p_orden, p_activo);
  else
    update public.palcos set nombre = upper(trim(p_nombre)), codigo = upper(trim(p_codigo)),
           cupo = p_cupo, orden = p_orden, activo = p_activo where id = p_id;
  end if;
end $$;

create or replace function public.guardar_config(p_clave text, p_valor text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform privado.exigir(array['admin']);
  update public.config set valor = p_valor where clave = p_clave;
  if not found then raise exception 'Configuración desconocida: %', p_clave; end if;
end $$;


-- Mantener activo el proyecto gratuito (Supabase pausa proyectos sin actividad por 7 días).
-- Lo llama la tarea automática de GitHub (ver README). No devuelve datos sensibles.
create or replace function public.ping() returns text
language sql security definer set search_path = public as $$
  select 'ok ' || (select count(*) from public.palcos)::text
$$;

-- ---------------------------------------------------------------------
--  SEGURIDAD DE FILAS (RLS): las tablas solo se leen lo necesario;
--  todo cambio pasa por las funciones de arriba.
-- ---------------------------------------------------------------------
alter table public.perfiles enable row level security;
alter table public.config   enable row level security;
alter table public.palcos   enable row level security;
alter table public.eventos  enable row level security;
alter table public.pases    enable row level security;
alter table public.escaneos enable row level security;

drop policy if exists perfil_propio on public.perfiles;
create policy perfil_propio on public.perfiles for select to authenticated
  using (id = auth.uid() or privado.rol_actual() = 'admin');

drop policy if exists config_leer on public.config;
create policy config_leer on public.config for select to authenticated
  using (privado.rol_actual() is not null);

drop policy if exists palcos_leer on public.palcos;
create policy palcos_leer on public.palcos for select to authenticated
  using (privado.rol_actual() is not null);

drop policy if exists eventos_leer on public.eventos;
create policy eventos_leer on public.eventos for select to authenticated
  using (privado.rol_actual() is not null);

-- pases y escaneos: sin políticas de lectura directa (solo vía funciones)

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
grant usage on schema privado to authenticated;
revoke all on all tables in schema privado from anon, authenticated;
grant select on public.perfiles, public.config, public.palcos, public.eventos to authenticated;
grant usage on schema public to anon, authenticated;
grant execute on function public.ping() to anon;
