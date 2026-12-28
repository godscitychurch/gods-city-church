-- Generational groups, workers' departments and offices become three separate lists.
-- Run once, after 004: Supabase > SQL Editor > New query > paste all of this > Run.
-- Members who were in Children's Ministry, Youth Ministry, Men's Fellowship or Women's Fellowship keep it as their
-- generational group. Their department becomes empty, ready for you to choose one. Nothing is deleted.

begin;

-- 1. THREE LISTS IN ONE TABLE ----------------------------------------------
alter table public.departments add column kind text not null default 'department' check (kind in ('department','group','office'));
alter table public.departments drop constraint departments_branch_id_name_key;
alter table public.departments add constraint departments_branch_kind_name unique (branch_id, kind, name);
grant insert (kind) on public.departments to authenticated;

update public.departments set kind = 'group' where name in ('Children''s Ministry','Youth Ministry','Men''s Fellowship','Women''s Fellowship');
-- If you already added an office as a department, it moves to the offices.
update public.departments set kind = 'office' where lower(trim(name)) in ('pastor','deacon','deaconess','general overseer');
insert into public.departments (branch_id, kind, name)
  select b.id, 'office', o from public.branches b cross join unnest(array['Pastor','Deacon','Deaconess','General Overseer']) o
  where not exists (select 1 from public.departments d where d.branch_id = b.id and d.kind = 'office' and lower(trim(d.name)) = lower(o));

-- 2. ONE OF EACH FOR EVERY MEMBER ------------------------------------------
alter table public.members add column group_id uuid, add column office_id uuid,
  add constraint members_group_same_branch foreign key (branch_id, group_id) references public.departments (branch_id, id),
  add constraint members_office_same_branch foreign key (branch_id, office_id) references public.departments (branch_id, id);
grant insert (group_id, office_id), update (group_id, office_id) on public.members to authenticated;

-- The activity log is paused for this move only, so it does not fill up with one line for each member.
alter table public.members disable trigger log;
update public.members m set group_id = d.id, department_id = null from public.departments d where d.id = m.department_id and d.kind = 'group';
update public.members m set office_id = d.id, department_id = null from public.departments d where d.id = m.department_id and d.kind = 'office';
alter table public.members enable trigger log;
update public.member_forms f set details = f.details || jsonb_build_object('group_id', d.id, 'department_id', '')
  from public.departments d where d.id::text = f.details->>'department_id' and d.kind = 'group';

-- Keeps a group out of the department box, and so on.
create function public.check_member_lists() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from departments d where (d.id = new.department_id and d.kind <> 'department') or (d.id = new.group_id and d.kind <> 'group') or (d.id = new.office_id and d.kind <> 'office')) then
    raise exception 'Choose the group, department and office from their own lists.';
  end if;
  return new;
end $$;
revoke all on function public.check_member_lists() from public, anon, authenticated;
create trigger check_member_lists before insert or update of department_id, group_id, office_id on public.members for each row execute function public.check_member_lists();

-- 3. NEW BRANCHES AND THE MEMBERS' FORM ------------------------------------
-- The form asks for the group and the department. An office is given by the church, so the form does not ask for it.

create or replace function public.on_new_branch() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into departments (branch_id, kind, name)
    select new.id, 'department', unnest(array['Ushering','Finance','Welfare','Administration','Choir','Media','Protocol','Prayer','Evangelism'])
    union all select new.id, 'group', unnest(array['Children''s Ministry','Youth Ministry','Men''s Fellowship','Women''s Fellowship'])
    union all select new.id, 'office', unnest(array['Pastor','Deacon','Deaconess','General Overseer']);
  return null;
end $$;

create or replace function public.open_form(form text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('branch', b.name, 'departments',
    (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'department'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'group'))
  from branches b where b.form_code = form and b.form_open and b.active
$$;

create or replace function public.send_form(form text, details jsonb, photo text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; d jsonb := '{}'; k text; v text; born date; joined date;
begin
  select id into b from branches where form_code = form and form_open and active for update;
  if b is null then raise exception 'This form is closed. Ask the church office for the new link.'; end if;
  if (select count(*) from member_forms where branch_id = b) >= 600 then raise exception 'The church office has many forms waiting. Please try again later.'; end if;
  -- Keep only the known answers, each at a sensible length.
  foreach k in array array['first_name','surname','other_names','sex','birth_date','phone','whatsapp','address','marital_status','occupation','department_id','group_id','joined_on','water_baptised','holy_ghost_baptised','emergency_name','emergency_phone'] loop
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
  if d->>'department_id' <> '' and not exists (select 1 from departments where id::text = d->>'department_id' and branch_id = b and kind = 'department') then d := d || '{"department_id":""}'; end if;
  if d->>'group_id' <> '' and not exists (select 1 from departments where id::text = d->>'group_id' and branch_id = b and kind = 'group') then d := d || '{"group_id":""}'; end if;
  if photo is not null and (photo not like 'data:image/jpeg;base64,%' or length(photo) >= 70000) then raise exception 'That photo cannot be used. Try another one.'; end if;
  -- The same person sending again replaces their first form while it is still waiting.
  delete from member_forms f where f.branch_id = b and f.details->>'phone' = d->>'phone'
    and lower(f.details->>'surname') = lower(d->>'surname') and lower(f.details->>'first_name') = lower(d->>'first_name');
  insert into member_forms (branch_id, details, photo) values (b, d, photo);
end $$;

create or replace function public.accept_form(form uuid, existing uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare f member_forms; d jsonb; m uuid; dep uuid; grp uuid;
begin
  select * into f from member_forms where id = form for update;
  if not found then raise exception 'This form has already been dealt with.'; end if;
  if not can('{forms}', 2, f.branch_id) then raise exception 'You do not have access to this branch.'; end if;
  d := f.details;
  select id into dep from departments where id::text = d->>'department_id' and branch_id = f.branch_id and kind = 'department';
  select id into grp from departments where id::text = d->>'group_id' and branch_id = f.branch_id and kind = 'group';
  if existing is null then
    insert into members (branch_id, first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_id, group_id, joined_on, water_baptised, holy_ghost_baptised, emergency_name, emergency_phone)
    values (f.branch_id, d->>'first_name', d->>'surname', d->>'other_names', d->>'sex', nullif(d->>'birth_date','')::date, d->>'phone', d->>'whatsapp', d->>'address', d->>'marital_status', d->>'occupation', dep, grp,
      nullif(d->>'joined_on','')::date, d->>'water_baptised' = 'true', d->>'holy_ghost_baptised' = 'true', d->>'emergency_name', d->>'emergency_phone') returning id into m;
  else
    -- An empty answer never wipes out what the church already has.
    update members set first_name = d->>'first_name', surname = d->>'surname', other_names = coalesce(nullif(d->>'other_names',''), other_names), sex = d->>'sex',
      birth_date = coalesce(nullif(d->>'birth_date','')::date, birth_date), phone = d->>'phone', whatsapp = coalesce(nullif(d->>'whatsapp',''), whatsapp), address = coalesce(nullif(d->>'address',''), address),
      marital_status = coalesce(nullif(d->>'marital_status',''), marital_status), occupation = coalesce(nullif(d->>'occupation',''), occupation), department_id = coalesce(dep, department_id), group_id = coalesce(grp, group_id),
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
