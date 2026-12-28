-- A member can work in more than one department.
-- Run once, after 005: Supabase > SQL Editor > New query > paste all of this > Run.
-- Every member keeps the department they have now. It becomes the first in their list.

begin;

alter table public.members add column department_ids uuid[] not null default '{}' check (cardinality(department_ids) <= 30);

-- The activity log is paused for this move only, so it does not fill up with one line for each member.
alter table public.members disable trigger log;
update public.members set department_ids = array[department_id] where department_id is not null;
alter table public.members enable trigger log;
update public.member_forms set details = (details - 'department_id') || jsonb_build_object('department_ids',
  case when coalesce(details->>'department_id', '') = '' then '[]'::jsonb else jsonb_build_array(details->>'department_id') end);

-- The list takes the place of the single department.
drop trigger check_member_lists on public.members;
alter table public.members drop column department_id;
grant insert (department_ids), update (department_ids) on public.members to authenticated;

-- Every choice must come from the right list of the member's own branch.
create or replace function public.check_member_lists() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.department_ids := array(select distinct x from unnest(new.department_ids) x);
  if exists (select 1 from unnest(new.department_ids) x where not exists (select 1 from departments d where d.id = x and d.branch_id = new.branch_id and d.kind = 'department'))
    or exists (select 1 from departments d where (d.id = new.group_id and d.kind <> 'group') or (d.id = new.office_id and d.kind <> 'office')) then
    raise exception 'Choose the group, departments and office from their own lists.';
  end if;
  return new;
end $$;
create trigger check_member_lists before insert or update of department_ids, group_id, office_id on public.members for each row execute function public.check_member_lists();

create or replace function public.send_form(form text, details jsonb, photo text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; d jsonb := '{}'; k text; v text; born date; joined date; ids jsonb;
begin
  select id into b from branches where form_code = form and form_open and active for update;
  if b is null then raise exception 'This form is closed. Ask the church office for the new link.'; end if;
  if (select count(*) from member_forms where branch_id = b) >= 600 then raise exception 'The church office has many forms waiting. Please try again later.'; end if;
  -- Keep only the known answers, each at a sensible length.
  foreach k in array array['first_name','surname','other_names','sex','birth_date','phone','whatsapp','address','marital_status','occupation','group_id','joined_on','water_baptised','holy_ghost_baptised','emergency_name','emergency_phone'] loop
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
  if d->>'group_id' <> '' and not exists (select 1 from departments where id::text = d->>'group_id' and branch_id = b and kind = 'group') then d := d || '{"group_id":""}'; end if;
  if photo is not null and (photo not like 'data:image/jpeg;base64,%' or length(photo) >= 70000) then raise exception 'That photo cannot be used. Try another one.'; end if;
  -- The same person sending again replaces their first form while it is still waiting.
  delete from member_forms f where f.branch_id = b and f.details->>'phone' = d->>'phone'
    and lower(f.details->>'surname') = lower(d->>'surname') and lower(f.details->>'first_name') = lower(d->>'first_name');
  insert into member_forms (branch_id, details, photo) values (b, d, photo);
end $$;

create or replace function public.accept_form(form uuid, existing uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare f member_forms; d jsonb; m uuid; deps uuid[]; grp uuid;
begin
  select * into f from member_forms where id = form for update;
  if not found then raise exception 'This form has already been dealt with.'; end if;
  if not can('{forms}', 2, f.branch_id) then raise exception 'You do not have access to this branch.'; end if;
  d := f.details;
  select coalesce(array_agg(id order by name), '{}') into deps from departments where d->'department_ids' ? id::text and branch_id = f.branch_id and kind = 'department';
  select id into grp from departments where id::text = d->>'group_id' and branch_id = f.branch_id and kind = 'group';
  if existing is null then
    insert into members (branch_id, first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_ids, group_id, joined_on, water_baptised, holy_ghost_baptised, emergency_name, emergency_phone)
    values (f.branch_id, d->>'first_name', d->>'surname', d->>'other_names', d->>'sex', nullif(d->>'birth_date','')::date, d->>'phone', d->>'whatsapp', d->>'address', d->>'marital_status', d->>'occupation', deps, grp,
      nullif(d->>'joined_on','')::date, d->>'water_baptised' = 'true', d->>'holy_ghost_baptised' = 'true', d->>'emergency_name', d->>'emergency_phone') returning id into m;
  else
    -- An empty answer never wipes out what the church already has.
    update members set first_name = d->>'first_name', surname = d->>'surname', other_names = coalesce(nullif(d->>'other_names',''), other_names), sex = d->>'sex',
      birth_date = coalesce(nullif(d->>'birth_date','')::date, birth_date), phone = d->>'phone', whatsapp = coalesce(nullif(d->>'whatsapp',''), whatsapp), address = coalesce(nullif(d->>'address',''), address),
      marital_status = coalesce(nullif(d->>'marital_status',''), marital_status), occupation = coalesce(nullif(d->>'occupation',''), occupation), department_ids = case when deps = '{}' then department_ids else deps end, group_id = coalesce(grp, group_id),
      joined_on = coalesce(nullif(d->>'joined_on','')::date, joined_on), water_baptised = water_baptised or d->>'water_baptised' = 'true', holy_ghost_baptised = holy_ghost_baptised or d->>'holy_ghost_baptised' = 'true',
      emergency_name = coalesce(nullif(d->>'emergency_name',''), emergency_name), emergency_phone = coalesce(nullif(d->>'emergency_phone',''), emergency_phone)
    where id = existing and branch_id = f.branch_id returning id into m;
    if m is null then raise exception 'That member is not in this branch.'; end if;
  end if;
  if f.photo is not null then insert into member_photos (member_id, data) values (m, f.photo) on conflict (member_id) do update set data = excluded.data; end if;
  delete from member_forms where id = form;
  return m;
end $$;

commit;

notify pgrst, 'reload schema';
