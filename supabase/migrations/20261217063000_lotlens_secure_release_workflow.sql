-- Apply only to the existing RTHC project. No unrelated tables are altered.
begin;
alter table public.lotlens_software_releases add column if not exists signed_metadata jsonb;
create table if not exists public.lotlens_devices (
 auth_user_id uuid not null references auth.users(id) on delete cascade, device_id uuid not null,
 installed_version text not null, last_seen timestamptz not null default now(), primary key(auth_user_id,device_id)
);
create table if not exists public.lotlens_activity (
 id bigint generated always as identity primary key, actor uuid references auth.users(id) on delete set null,
 action text not null, details jsonb not null default '{}', created_at timestamptz not null default now()
);
alter table public.lotlens_devices enable row level security;
alter table public.lotlens_activity enable row level security;
revoke all on public.lotlens_devices,public.lotlens_activity from public,anon,authenticated;
grant select,insert,update,delete on public.lotlens_devices,public.lotlens_activity to service_role;
grant usage,select on sequence public.lotlens_activity_id_seq to service_role;
-- Upload-only staging; no user-side update/delete of published objects. No public downloads.
create policy lotlens_admin_stage_insert on storage.objects for insert to authenticated with check (
 bucket_id='lotlens-releases' and (storage.foldername(name))[1]='staging' and (storage.foldername(name))[2]=(select auth.uid())::text
 and exists(select 1 from public.lotlens_user_access a where a.auth_user_id=(select auth.uid()) and a.is_active and a.role='SUPER_ADMIN')
 and not exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and upper(u.status)<>'ACTIVE')
);
-- Service-only atomic mutation. All release publishers serialize; user-supplied version cannot downgrade.
create or replace function public.lotlens_publish_verified_release(p_version text,p_installer text,p_manifest text,p_blockmap text,p_sha text,p_size bigint,p_notes text,p_metadata jsonb,p_actor uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 perform pg_advisory_xact_lock(62026001);
 if not exists(select 1 from public.lotlens_user_access where auth_user_id=p_actor and role='SUPER_ADMIN' and is_active) then raise exception 'Access denied'; end if;
 if p_version !~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' then raise exception 'Invalid version'; end if;
 if exists(select 1 from public.lotlens_software_releases where string_to_array(version,'.')::numeric[] >= string_to_array(p_version,'.')::numeric[]) then raise exception 'Version must be newer'; end if;
 insert into public.lotlens_software_releases(version,installer_path,manifest_path,blockmap_path,sha512,size_bytes,release_notes,status,published_at,signed_metadata)
 values(p_version,p_installer,p_manifest,p_blockmap,p_sha,p_size,p_notes,'published',now(),p_metadata) returning id into v_id;
 insert into public.lotlens_activity(actor,action,details) values(p_actor,'PUBLISH',jsonb_build_object('version',p_version,'release_id',v_id));
 return v_id;
end $$;
revoke all on function public.lotlens_publish_verified_release(text,text,text,text,text,bigint,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.lotlens_publish_verified_release(text,text,text,text,text,bigint,text,jsonb,uuid) to service_role;
create or replace function public.lotlens_set_ho_access(p_actor uuid,p_target uuid,p_active boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(62026002);
 if not exists(select 1 from public.lotlens_user_access where auth_user_id=p_actor and role='SUPER_ADMIN' and is_active) then raise exception 'Access denied'; end if;
 if not exists(select 1 from public.users where auth_user_id=p_target and upper(status)='ACTIVE') then raise exception 'Employee not active'; end if;
 if exists(select 1 from public.lotlens_user_access where auth_user_id=p_target and role='SUPER_ADMIN') then raise exception 'Cannot change superadmin'; end if;
 insert into public.lotlens_user_access(auth_user_id,role,is_active) values(p_target,'HO',p_active)
 on conflict(auth_user_id) do update set is_active=excluded.is_active where lotlens_user_access.role='HO';
 insert into public.lotlens_activity(actor,action,details) values(p_actor,'HO_ACCESS',jsonb_build_object('target',p_target,'active',p_active));
end $$;
revoke all on function public.lotlens_set_ho_access(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.lotlens_set_ho_access(uuid,uuid,boolean) to service_role;
commit;
