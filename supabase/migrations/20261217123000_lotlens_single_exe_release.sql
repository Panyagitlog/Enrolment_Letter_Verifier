-- Lot Lens only. Applied to live project; do not re-run older migration on production.
begin;
alter table public.lotlens_software_releases drop constraint lotlens_software_releases_version_check;
alter table public.lotlens_software_releases add constraint lotlens_software_releases_version_check check (version ~ '^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$');
alter table public.lotlens_software_releases drop constraint lotlens_software_releases_check;
alter table public.lotlens_software_releases add constraint lotlens_software_releases_check check (status <> 'published' or (sha512 is not null and size_bytes is not null and published_at is not null and signed_metadata is not null and (manifest_path is not null or blockmap_path is null)));
drop policy lotlens_admin_stage_insert on storage.objects;
create policy lotlens_admin_stage_insert on storage.objects for insert to authenticated with check (
 bucket_id='lotlens-releases' and (storage.foldername(name))[1]='staging' and (storage.foldername(name))[2]=(select auth.uid())::text
 and array_length(storage.foldername(name),1)=3 and (storage.foldername(name))[3] ~ '^[0-9a-f-]{36}$'
 and (storage.filename(name)='latest.yml' or storage.filename(name) ~ '^Enrolment-Letter-Verifier-Setup-[0-9]+[.][0-9]+[.][0-9]+[.]exe([.]blockmap)?$')
 and coalesce((select auth.jwt()->>'is_anonymous'),'false')='false'
 and exists(select 1 from public.lotlens_user_access a where a.auth_user_id=(select auth.uid()) and a.is_active and a.role='SUPER_ADMIN')
 and not exists(select 1 from public.users u where u.auth_user_id=(select auth.uid()) and upper(u.status)<>'ACTIVE')
);
create or replace function public.lotlens_publish_verified_release(p_version text,p_installer text,p_manifest text,p_blockmap text,p_sha text,p_size bigint,p_notes text,p_metadata jsonb,p_actor uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 perform pg_advisory_xact_lock(62026001);
 if not exists(select 1 from public.lotlens_user_access where auth_user_id=p_actor and role='SUPER_ADMIN' and is_active) then raise exception 'Access denied'; end if;
 if exists(select 1 from public.users where auth_user_id=p_actor and upper(status)<>'ACTIVE') then raise exception 'Access denied'; end if;
 if p_version !~ '^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$' then raise exception 'Invalid version'; end if;
 if p_installer is null or p_sha is null or p_size is null or p_size<=0 or p_metadata is null then raise exception 'Missing verified installer metadata'; end if;
 if p_manifest is null and p_blockmap is not null then raise exception 'Unexpected blockmap'; end if;
 if exists(select 1 from public.lotlens_software_releases where string_to_array(version,'.')::numeric[] >= string_to_array(p_version,'.')::numeric[]) then raise exception 'Version must be newer'; end if;
 insert into public.lotlens_software_releases(version,installer_path,manifest_path,blockmap_path,sha512,size_bytes,release_notes,status,published_at,signed_metadata)
 values(p_version,p_installer,p_manifest,p_blockmap,p_sha,p_size,p_notes,'published',now(),p_metadata) returning id into v_id;
 insert into public.lotlens_activity(actor,action,details) values(p_actor,'PUBLISH',jsonb_build_object('version',p_version,'release_id',v_id));
 return v_id;
end $$;
revoke all on function public.lotlens_publish_verified_release(text,text,text,text,text,bigint,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.lotlens_publish_verified_release(text,text,text,text,text,bigint,text,jsonb,uuid) to service_role;
commit;
