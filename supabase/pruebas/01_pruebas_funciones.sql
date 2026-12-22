-- Pruebas automáticas de las funciones (ejecutar en un PostgreSQL local después de 00_simular_supabase_local.sql y schema.sql)
-- NO ejecutar en el proyecto real de Supabase: crea usuarios y pases de prueba.
\set ON_ERROR_STOP 0
\pset format unaligned
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','gerente@teatro.pe','{"nombre":"Gerente"}'),
 ('00000000-0000-0000-0000-00000000000b','impresion@teatro.pe','{"nombre":"Encargada"}'),
 ('00000000-0000-0000-0000-00000000000c','control1@teatro.pe','{"nombre":"Control 1"}'),
 ('00000000-0000-0000-0000-00000000000d','control2@teatro.pe','{"nombre":"Control 2"}'),
 ('00000000-0000-0000-0000-00000000000e','intruso@x.pe','{}');
select 'perfiles', nombre, rol, activo from perfiles order by correo;
set role authenticated;
-- 1) usuario pendiente no puede emitir
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000e';
select 'pendiente emite:' , count(*) from emitir_pases('X',current_date,'18:00','l','p','b','[{"palco_id":1,"cantidad":1}]');
-- 2) gerente configura roles
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
select actualizar_usuario('00000000-0000-0000-0000-00000000000b','Encargada','emisor',true);
select actualizar_usuario('00000000-0000-0000-0000-00000000000c','Control 1','control',true);
select actualizar_usuario('00000000-0000-0000-0000-00000000000d','Control 2','control',true);
select 'admin se quita:', actualizar_usuario('00000000-0000-0000-0000-00000000000a','G','control',true);
-- 3) emisora emite evento de HOY y de mañana
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000b';
select 'excede cupo:', count(*) from emitir_pases('Prueba',(now() at time zone 'America/Lima')::date,'18:00','l','p','b','[{"palco_id":2,"cantidad":14}]');
create temp table em as select * from emitir_pases('Grinch',(now() at time zone 'America/Lima')::date,'18:00','Teatro Municipal del Cusco','Ingreso principal / cafetín','Invitado(a)',
 (select jsonb_agg(jsonb_build_object('palco_id',id,'cantidad',cupo)) from palcos));
select 'emitidos', count(*), min(serial), max(serial) from em;
select 'qr ejemplo', qr from em limit 1;
create temp table em2 as select * from emitir_pases('Mañana',(now() at time zone 'America/Lima')::date+1,'19:30','l','p','b','[{"palco_id":3,"cantidad":2}]');
-- emisor no puede validar
select 'emisor valida:', validar_pase((select qr from em limit 1));
-- 4) control valida
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000c';
select 'ok:', validar_pase((select qr from em where serial like '%00001'));
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000d';
select 'copia en otro celular:', validar_pase((select qr from em where serial like '%00001'));
select 'falso (firma cambiada):', validar_pase(regexp_replace((select qr from em where serial like '%00002'),'.$','0'));
select 'inventado:', validar_pase('TMC2|TMC-COR-2026-99999|ABCDEF0123456789');
select 'basura:', validar_pase('hola');
select 'otra fecha:', validar_pase((select qr from em2 limit 1));
-- 5) anular y reemplazar
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000b';
select 'anular:', anular_pase((select serial from em where serial like '%00003'),'Perdido');
create temp table rp as select * from reemplazar_pase((select serial from em where serial like '%00004'),'Se mojó');
select 'reemplazo:', serial, anulado, k, palco_nombre from rp;
select 'reemplazar ya ingresado:', count(*) from reemplazar_pase((select serial from em where serial like '%00001'),'x');
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000c';
select 'anulado:', validar_pase((select qr from em where serial like '%00003'));
select 'reemplazado viejo:', validar_pase((select qr from em where serial like '%00004'));
select 'reemplazo nuevo:', validar_pase((select qr from rp));
-- 6) reingreso
select 'salida sin habilitar:', registrar_salida((select serial from em where serial like '%00001'));
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000a';
select guardar_config('permitir_reingreso','true');
set request.jwt.claim.sub='00000000-0000-0000-0000-00000000000c';
select 'salida:', registrar_salida((select serial from em where serial like '%00001'))->>'serial';
select 'reingreso:', validar_pase((select qr from em where serial like '%00001'))->>'resultado';
select 'tercer ingreso:', validar_pase((select qr from em where serial like '%00001'))->>'resultado';
-- 7) lecturas
select 'resumen:', resumen_evento((select evento_id from em limit 1))::text;
select 'eventos:', count(*) from lista_eventos();
select 'leer pases directo:', count(*) from pases;
select 'leer secreto:', count(*) from privado.secreto;
reset role;
set role anon;
select 'anon valida:', validar_pase('x');
reset role;
