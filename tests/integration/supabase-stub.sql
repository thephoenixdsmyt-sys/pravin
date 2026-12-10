-- Stand-ins for Supabase-managed schemas, used only by the local PostgreSQL integration test.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)$$;
create table auth.users (id uuid primary key, is_anonymous bool not null default false, email text, raw_user_meta_data jsonb default '{}');
grant usage on schema auth to anon,authenticated;
create schema storage;
create table storage.buckets (id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets,name text,unique(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated;
grant select on storage.objects to anon,authenticated;
grant insert,delete on storage.objects to authenticated;
create schema realtime;
create table realtime.messages (id uuid primary key default gen_random_uuid(),extension text);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')$$;
create publication supabase_realtime;

