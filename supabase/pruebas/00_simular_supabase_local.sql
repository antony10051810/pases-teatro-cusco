-- Solo para pruebas locales: imita lo mínimo de Supabase
create schema if not exists auth;
create schema if not exists extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
do $$ begin create role anon nologin; exception when others then null; end $$;
do $$ begin create role authenticated nologin; exception when others then null; end $$;
grant usage on schema auth, extensions, public to anon, authenticated;
