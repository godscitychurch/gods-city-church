-- Members' photos are kept only in the church's Google Drive, and the app loads them from there.
-- Run once, after 009: Supabase > SQL Editor > New query > paste all of this > Run.
-- This takes the place of 010. It works whether or not you ran 010.
--
-- What happens to photos already in Supabase: the script in the church's Google account saves each one in Drive first.
-- Only when Drive has it is it removed from Supabase. Until the script is set up, they stay where they are.
-- Nobody gets a public link. To open or save a photo, the app gets a pass from this database that works for one photo
-- and for a short time. The database gives it only to accounts that may see that member. The script checks every pass.

begin;

-- 1. THE LINK WITH GOOGLE DRIVE -------------------------------------------

create table if not exists public.drive_link (
  only_one  boolean primary key default true check (only_one),
  code      text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), -- the secret shared with the script
  last_seen timestamptz
);
insert into public.drive_link default values on conflict do nothing;
alter table public.drive_link add column url text check (url ~ '^https://script\.google\.com/(a/macros/[A-Za-z0-9.-]+|macros)/s/[A-Za-z0-9_-]+/exec$');

-- Files that Drive should put in its bin: replaced photos, refused forms and deleted members.
create table public.drive_bin (file_id text primary key, at timestamptz not null default now());

-- A photo is now the number of a file in Drive. data is only for photos still waiting to be moved.
alter table public.member_photos add column file_id text unique check (file_id ~ '^[A-Za-z0-9_-]{1,200}$'), add column filed text,
  alter column data drop not null, add constraint member_photos_somewhere check (data is not null or file_id is not null);
alter table public.member_forms add column file_id text unique check (file_id ~ '^[A-Za-z0-9_-]{1,200}$');

-- If 010 was used, its copies go to the bin once the photos are saved again.
do $$ begin
  if to_regclass('public.drive_copies') is not null then
    insert into drive_bin (file_id) select file_id from drive_copies on conflict do nothing;
    drop table drive_copies;
  end if;
end $$;
drop function if exists public.drive_photos(text, jsonb);
drop function if exists public.drive_status();
drop function if exists public.drive_restart();

alter table public.drive_link enable row level security;
alter table public.drive_bin enable row level security;
revoke all on public.drive_link, public.drive_bin from public, anon, authenticated;
-- No account may write a file number by hand. Only the functions below do.
revoke insert, update on public.member_photos from authenticated;
grant insert (member_id, data), update (member_id, data) on public.member_photos to authenticated;

create function public.drive_forget() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.file_id is not null and not exists (select 1 from member_photos where file_id = old.file_id) and not exists (select 1 from member_forms where file_id = old.file_id) then
    insert into drive_bin (file_id) values (old.file_id) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger drive_forget after delete or update of file_id on public.member_photos for each row execute function public.drive_forget();
create trigger drive_forget after delete or update of file_id on public.member_forms for each row execute function public.drive_forget();

-- 2. PASSES ----------------------------------------------------------------

-- A pass says what may be done, with which photo, and until when. The last part can only be made by someone who knows the code.
create function public.drive_pass(what text, which text, seconds int) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select body || '.' || encode(sha256(convert_to(l.code || encode(sha256(convert_to(l.code || body, 'UTF8')), 'hex'), 'UTF8')), 'hex')
  from drive_link l, lateral (select what || '.' || which || '.' || (extract(epoch from now())::bigint + seconds) as body) x
$$;

-- For the app: how to open a photo. Empty when there is none. "data" is a photo not moved to Drive yet.
create function public.see_photo(member uuid default null, form uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p record;
begin
  if form is null then select f.data, f.file_id, m.branch_id into p from member_photos f join members m on m.id = f.member_id where f.member_id = member and can('{members}', 1, m.branch_id);
  else select f.photo as data, f.file_id, f.branch_id into p from member_forms f where f.id = form and can('{forms}', 2, f.branch_id); end if;
  if p.data is not null then return jsonb_build_object('data', p.data); end if;
  if p.file_id is null then return null; end if;
  return (select jsonb_build_object('url', l.url, 'pass', drive_pass('see', p.file_id, 600)) from drive_link l where l.url is not null);
end $$;

-- For the app: how to save a member's photo.
create function public.add_photo(member uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from members m where m.id = member and can('{members}', 2, m.branch_id)) then raise exception 'Your account does not have access to do this.'; end if;
  if (select url from drive_link) is null then raise exception 'Photos are kept in Google Drive, and it is not set up yet. The Administrator does it on the page "Photos in Google Drive".'; end if;
  return (select jsonb_build_object('url', l.url, 'pass', drive_pass('add', 'member:' || member, 600)) from drive_link l);
end $$;

-- 3. FOR THE SCRIPT IN GOOGLE ----------------------------------------------

create function public.drive_check(secret text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from drive_link where code = secret) then raise exception 'This script is old. Copy the new one from the app.'; end if;
end $$;

-- Where a photo belongs in Drive: the folder and the name.
create function public.drive_place(which text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('folder', b.name, 'name', b.code || '-' || lpad(m.member_no::text, 4, '0') || ' ' || concat_ws(' ', m.surname, m.first_name, nullif(m.other_names, '')) || '.jpg')
    from members m join branches b on b.id = m.branch_id where 'member:' || m.id = which
  union all
  select jsonb_build_object('folder', 'Waiting to be checked', 'name', concat_ws(' ', f.details->>'surname', f.details->>'first_name') || ' (' || left(f.id::text, 8) || ').jpg')
    from member_forms f where 'form:' || f.id = which
$$;

-- Drive has saved a photo. A form takes one photo only.
create function public.drive_saved(secret text, which text, file text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare place jsonb;
begin
  perform drive_check(secret);
  place := drive_place(which);
  if place is null then raise exception 'That person is no longer in the list.'; end if;
  if which like 'member:%' then
    insert into member_photos (member_id, file_id, filed) values (substr(which, 8)::uuid, file, place::text)
      on conflict (member_id) do update set file_id = excluded.file_id, filed = excluded.filed, data = null;
  else
    update member_forms set file_id = file where 'form:' || id = which and file_id is null and photo is null;
    if not found then raise exception 'This form already has a photo.'; end if;
  end if;
  return place;
end $$;

-- Every 10 minutes the script says what it has done, and gets what is left to do.
create function public.drive_jobs(secret text, done jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform drive_check(secret);
  update drive_link set last_seen = now() where only_one;
  -- A photo leaves Supabase only here, when Drive has saved that very photo.
  update member_photos p set file_id = x->>'file', filed = x->>'place', data = null from jsonb_array_elements(coalesce(done->'saved', '[]')) x where 'member:' || p.member_id = x->>'which' and md5(p.data) = x->>'mark';
  update member_forms f set file_id = x->>'file', photo = null from jsonb_array_elements(coalesce(done->'saved', '[]')) x where 'form:' || f.id = x->>'which' and md5(f.photo) = x->>'mark';
  -- If the photo was changed or removed meanwhile, that file is not needed.
  insert into drive_bin (file_id) select x->>'file' from jsonb_array_elements(coalesce(done->'saved', '[]')) x
    where not exists (select 1 from member_photos where file_id = x->>'file') and not exists (select 1 from member_forms where file_id = x->>'file') on conflict do nothing;
  update member_photos p set filed = x->>'place' from jsonb_array_elements(coalesce(done->'moved', '[]')) x where p.file_id = x->>'file';
  delete from drive_bin where file_id in (select jsonb_array_elements_text(coalesce(done->'binned', '[]')));
  return jsonb_build_object(
    'save', (select coalesce(jsonb_agg(jsonb_build_object('which', w.which, 'mark', md5(w.photo), 'place', drive_place(w.which), 'photo', split_part(w.photo, ',', 2))), '[]') from (
      select 'member:' || member_id as which, data as photo from member_photos where data is not null union all select 'form:' || id, photo from member_forms where photo is not null limit 20) w),
    'move', (select coalesce(jsonb_agg(jsonb_build_object('file', w.file_id, 'place', w.place)), '[]') from (
      select p.file_id, drive_place('member:' || p.member_id) as place from member_photos p where p.data is null and p.filed is distinct from drive_place('member:' || p.member_id)::text limit 40) w),
    'bin', (select coalesce(jsonb_agg(w.file_id), '[]') from (select file_id from drive_bin order by at limit 40) w));
end $$;

-- 4. THE ADMINISTRATOR'S PAGE ----------------------------------------------

create function public.drive_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then raise exception 'Only the administrator can open this.'; end if;
  return (select jsonb_build_object('code', l.code, 'url', l.url, 'last_seen', l.last_seen, 'pass', drive_pass('try', 'link', 600),
    'saved', (select count(*) from member_photos where file_id is not null) + (select count(*) from member_forms where file_id is not null),
    'waiting', (select count(*) from member_photos where data is not null) + (select count(*) from member_forms where photo is not null)) from drive_link l);
end $$;

create function public.drive_connect(address text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then raise exception 'Only the administrator can do this.'; end if;
  update drive_link set url = trim(address) where only_one;
end $$;

-- A new code stops the old script at once. The photos stay in Drive.
create function public.drive_restart() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then raise exception 'Only the administrator can do this.'; end if;
  update drive_link set code = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), url = null, last_seen = null where only_one;
end $$;

-- 5. THE MEMBERS' FORM -----------------------------------------------------

-- "photos" says whether the form may ask for a photo. It may once Google Drive is connected.
create or replace function public.open_form(form text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('photos', (select url is not null from drive_link), 'branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name,
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'department'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'group'),
    'offices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'office')) order by b.name) from branches b where b.form_open and b.active), '[]'))
    || coalesce((select jsonb_build_object('chosen', b.id, 'branch', b.name,
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'department'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'group'),
    'offices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'office')) from branches b where b.form_code = form and b.form_open and b.active), '{}')
  where exists (select 1 from church_form where code = form) or exists (select 1 from branches where form_code = form)
$$;

drop function public.send_form(text, jsonb, text);
create function public.send_form(form text, details jsonb, photo text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; d jsonb := '{}'; k text; v text; born date; joined date; ids jsonb; grps jsonb; new_id uuid;
begin
  if not exists (select 1 from church_form where code = form) and not exists (select 1 from branches where form_code = form) then raise exception 'This link is old. Ask the church office for the new one.'; end if;
  -- The branch the member chose. A page opened before this change sends none, so its own link says which branch.
  select id into b from branches where form_open and active and case when coalesce(details->>'branch_id', '') = '' then form_code = form else id::text = details->>'branch_id' end for update;
  if b is null then raise exception 'Choose your branch from the list.'; end if;
  if (select count(*) from member_forms where branch_id = b) >= 600 then raise exception 'The church office has many forms waiting. Please try again later.'; end if;
  -- Keep only the known answers, each at a sensible length.
  foreach k in array array['first_name','surname','other_names','sex','birth_date','phone','whatsapp','address','marital_status','occupation','office_id','joined_on','water_baptised','holy_ghost_baptised','emergency_name','emergency_phone'] loop
    v := trim(coalesce(details->>k, ''));
    if length(v) > (case k when 'address' then 200 else 60 end) then raise exception 'One of the answers is too long.'; end if;
    d := d || jsonb_build_object(k, v);
  end loop;
  if d->>'first_name' = '' or d->>'surname' = '' then raise exception 'Write your surname and first name.'; end if;
  if d->>'sex' not in ('male','female') then raise exception 'Choose male or female.'; end if;
  if length(d->>'phone') < 9 then raise exception 'Write your phone number.'; end if;
  if d->>'marital_status' not in ('','single','married','widowed','divorced') then raise exception 'Choose your marital status from the list.'; end if;
  begin born := nullif(d->>'birth_date','')::date; joined := nullif(d->>'joined_on','')::date;
  exception when others then raise exception 'One of the dates is not right.'; end;
  if born not between '1900-01-01' and current_date or joined not between '1900-01-01' and current_date then raise exception 'One of the dates is not right.'; end if;
  -- Keep only real departments of this branch. A page opened before this change still sends one department_id.
  ids := case when jsonb_typeof(details->'department_ids') = 'array' then details->'department_ids' else jsonb_build_array(details->>'department_id') end;
  d := d || jsonb_build_object('department_ids', (select coalesce(jsonb_agg(x.id order by x.name), '[]') from departments x where x.branch_id = b and x.kind = 'department' and ids ? x.id::text));
  -- The same for groups. A page opened before this change still sends one group_id.
  grps := case when jsonb_typeof(details->'group_ids') = 'array' then details->'group_ids' else jsonb_build_array(details->>'group_id') end;
  d := d || jsonb_build_object('group_ids', (select coalesce(jsonb_agg(x.id order by x.name), '[]') from departments x where x.branch_id = b and x.kind = 'group' and grps ? x.id::text));
  if d->>'office_id' <> '' and not exists (select 1 from departments where id::text = d->>'office_id' and branch_id = b and kind = 'office') then d := d || '{"office_id":""}'; end if;
  if photo is not null and (photo not like 'data:image/jpeg;base64,%' or length(photo) >= 70000) then raise exception 'That photo cannot be used. Try another one.'; end if;
  -- The same person sending again replaces their first form while it is still waiting.
  delete from member_forms f where f.branch_id = b and f.details->>'phone' = d->>'phone'
    and lower(f.details->>'surname') = lower(d->>'surname') and lower(f.details->>'first_name') = lower(d->>'first_name');
  insert into member_forms (branch_id, details, photo) values (b, d, photo) returning id into new_id;
  -- The page uses this pass to send the photo straight to Google Drive.
  return (select jsonb_build_object('url', l.url, 'pass', drive_pass('add', 'form:' || new_id, 3600)) from drive_link l where l.url is not null);
end $$;

create or replace function public.accept_form(form uuid, existing uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare f member_forms; d jsonb; m uuid; deps uuid[]; grps uuid[]; ofc uuid;
begin
  select * into f from member_forms where id = form for update;
  if not found then raise exception 'This form has already been dealt with.'; end if;
  if not can('{forms}', 2, f.branch_id) then raise exception 'You do not have access to this branch.'; end if;
  d := f.details;
  select coalesce(array_agg(id order by name), '{}') into deps from departments where d->'department_ids' ? id::text and branch_id = f.branch_id and kind = 'department';
  select coalesce(array_agg(id order by name), '{}') into grps from departments where d->'group_ids' ? id::text and branch_id = f.branch_id and kind = 'group';
  select id into ofc from departments where id::text = d->>'office_id' and branch_id = f.branch_id and kind = 'office';
  if existing is null then
    insert into members (branch_id, first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_ids, group_ids, office_asked, joined_on, water_baptised, holy_ghost_baptised, emergency_name, emergency_phone)
    values (f.branch_id, d->>'first_name', d->>'surname', d->>'other_names', d->>'sex', nullif(d->>'birth_date','')::date, d->>'phone', d->>'whatsapp', d->>'address', d->>'marital_status', d->>'occupation', deps, grps, ofc,
      nullif(d->>'joined_on','')::date, d->>'water_baptised' = 'true', d->>'holy_ghost_baptised' = 'true', d->>'emergency_name', d->>'emergency_phone') returning id into m;
  else
    -- An empty answer never wipes out what the church already has.
    update members set first_name = d->>'first_name', surname = d->>'surname', other_names = coalesce(nullif(d->>'other_names',''), other_names), sex = d->>'sex',
      birth_date = coalesce(nullif(d->>'birth_date','')::date, birth_date), phone = d->>'phone', whatsapp = coalesce(nullif(d->>'whatsapp',''), whatsapp), address = coalesce(nullif(d->>'address',''), address),
      marital_status = coalesce(nullif(d->>'marital_status',''), marital_status), occupation = coalesce(nullif(d->>'occupation',''), occupation), department_ids = case when deps = '{}' then department_ids else deps end, group_ids = case when grps = '{}' then group_ids else grps end, office_asked = coalesce(ofc, office_asked),
      joined_on = coalesce(nullif(d->>'joined_on','')::date, joined_on), water_baptised = water_baptised or d->>'water_baptised' = 'true', holy_ghost_baptised = holy_ghost_baptised or d->>'holy_ghost_baptised' = 'true',
      emergency_name = coalesce(nullif(d->>'emergency_name',''), emergency_name), emergency_phone = coalesce(nullif(d->>'emergency_phone',''), emergency_phone)
    where id = existing and branch_id = f.branch_id returning id into m;
    if m is null then raise exception 'That member is not in this branch.'; end if;
  end if;
  if f.photo is not null or f.file_id is not null then insert into member_photos (member_id, data, file_id) values (m, f.photo, f.file_id)
    on conflict (member_id) do update set data = excluded.data, file_id = coalesce(excluded.file_id, member_photos.file_id), filed = null; end if;
  delete from member_forms where id = form;
  return m;
end $$;

revoke all on function public.drive_forget(), public.drive_pass(text, text, int), public.see_photo(uuid, uuid), public.add_photo(uuid), public.drive_check(text), public.drive_place(text), public.drive_saved(text, text, text),
  public.drive_jobs(text, jsonb), public.drive_status(), public.drive_connect(text), public.drive_restart(), public.send_form(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.see_photo(uuid, uuid), public.add_photo(uuid), public.drive_status(), public.drive_connect(text), public.drive_restart(), public.send_form(text, jsonb, text) to authenticated;
grant execute on function public.drive_saved(text, text, text), public.drive_jobs(text, jsonb), public.send_form(text, jsonb, text) to anon;

commit;

notify pgrst, 'reload schema';
