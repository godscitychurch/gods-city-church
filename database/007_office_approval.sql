-- Members can choose their office on the form. It shows on their profile only after the Administrator approves it.
-- Run once, after 006: Supabase > SQL Editor > New query > paste all of this > Run.
-- Offices that members already have stay as they are. Nothing is changed or deleted.

begin;

-- The office a member asked for. It is not their office yet.
alter table public.members add column office_asked uuid,
  add constraint members_asked_same_branch foreign key (branch_id, office_asked) references public.departments (branch_id, id);
create index members_office_asked on public.members (branch_id) where office_asked is not null;

-- Only the Administrator gives an office. When anyone else picks one on a profile, it becomes a request.
create or replace function public.check_member_lists() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare had uuid := case when tg_op = 'UPDATE' then old.office_id end;
begin
  if auth.uid() is not null and not is_admin() and new.office_id is distinct from had then
    new.office_asked := new.office_id;
    new.office_id := had;
  end if;
  if new.office_asked = new.office_id then new.office_asked := null; end if;
  new.department_ids := array(select distinct x from unnest(new.department_ids) x);
  if exists (select 1 from unnest(new.department_ids) x where not exists (select 1 from departments d where d.id = x and d.branch_id = new.branch_id and d.kind = 'department'))
    or exists (select 1 from departments d where (d.id = new.group_id and d.kind <> 'group') or (d.id in (new.office_id, new.office_asked) and d.kind <> 'office')) then
    raise exception 'Choose the group, departments and office from their own lists.';
  end if;
  return new;
end $$;
drop trigger check_member_lists on public.members;
create trigger check_member_lists before insert or update of department_ids, group_id, office_id, office_asked on public.members for each row execute function public.check_member_lists();

-- The Administrator's answer to a request.
create function public.decide_office(member uuid, approve boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m members; title text;
begin
  if not is_admin() then raise exception 'Only the administrator can approve an office.'; end if;
  select * into m from members where id = member for update;
  if m.office_asked is null then raise exception 'This has already been dealt with.'; end if;
  select name into title from departments where id = m.office_asked;
  update members set office_id = case when approve then office_asked else office_id end, office_asked = null where id = member;
  insert into activity_log (branch_id, who, action, about) values (m.branch_id, auth.uid(), case when approve then 'approved office' else 'refused office' end, m.surname || ' ' || m.first_name || ', ' || title);
end $$;
revoke all on function public.decide_office(uuid, boolean) from public, anon, authenticated;
grant execute on function public.decide_office(uuid, boolean) to authenticated;

-- The form now asks for the office, and adding the person keeps it as a request.
create or replace function public.open_form(form text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('branch', b.name, 'departments',
    (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'department'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'group'),
    'offices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'office'))
  from branches b where b.form_code = form and b.form_open and b.active
$$;

create or replace function public.send_form(form text, details jsonb, photo text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; d jsonb := '{}'; k text; v text; born date; joined date; ids jsonb;
begin
  select id into b from branches where form_code = form and form_open and active for update;
  if b is null then raise exception 'This form is closed. Ask the church office for the new link.'; end if;
  if (select count(*) from member_forms where branch_id = b) >= 600 then raise exception 'The church office has many forms waiting. Please try again later.'; end if;
  -- Keep only the known answers, each at a sensible length.
  foreach k in array array['first_name','surname','other_names','sex','birth_date','phone','whatsapp','address','marital_status','occupation','group_id','office_id','joined_on','water_baptised','holy_ghost_baptised','emergency_name','emergency_phone'] loop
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
  if d->>'office_id' <> '' and not exists (select 1 from departments where id::text = d->>'office_id' and branch_id = b and kind = 'office') then d := d || '{"office_id":""}'; end if;
  if photo is not null and (photo not like 'data:image/jpeg;base64,%' or length(photo) >= 70000) then raise exception 'That photo cannot be used. Try another one.'; end if;
  -- The same person sending again replaces their first form while it is still waiting.
  delete from member_forms f where f.branch_id = b and f.details->>'phone' = d->>'phone'
    and lower(f.details->>'surname') = lower(d->>'surname') and lower(f.details->>'first_name') = lower(d->>'first_name');
  insert into member_forms (branch_id, details, photo) values (b, d, photo);
end $$;

create or replace function public.accept_form(form uuid, existing uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare f member_forms; d jsonb; m uuid; deps uuid[]; grp uuid; ofc uuid;
begin
  select * into f from member_forms where id = form for update;
  if not found then raise exception 'This form has already been dealt with.'; end if;
  if not can('{forms}', 2, f.branch_id) then raise exception 'You do not have access to this branch.'; end if;
  d := f.details;
  select coalesce(array_agg(id order by name), '{}') into deps from departments where d->'department_ids' ? id::text and branch_id = f.branch_id and kind = 'department';
  select id into grp from departments where id::text = d->>'group_id' and branch_id = f.branch_id and kind = 'group';
  select id into ofc from departments where id::text = d->>'office_id' and branch_id = f.branch_id and kind = 'office';
  if existing is null then
    insert into members (branch_id, first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_ids, group_id, office_asked, joined_on, water_baptised, holy_ghost_baptised, emergency_name, emergency_phone)
    values (f.branch_id, d->>'first_name', d->>'surname', d->>'other_names', d->>'sex', nullif(d->>'birth_date','')::date, d->>'phone', d->>'whatsapp', d->>'address', d->>'marital_status', d->>'occupation', deps, grp, ofc,
      nullif(d->>'joined_on','')::date, d->>'water_baptised' = 'true', d->>'holy_ghost_baptised' = 'true', d->>'emergency_name', d->>'emergency_phone') returning id into m;
  else
    -- An empty answer never wipes out what the church already has.
    update members set first_name = d->>'first_name', surname = d->>'surname', other_names = coalesce(nullif(d->>'other_names',''), other_names), sex = d->>'sex',
      birth_date = coalesce(nullif(d->>'birth_date','')::date, birth_date), phone = d->>'phone', whatsapp = coalesce(nullif(d->>'whatsapp',''), whatsapp), address = coalesce(nullif(d->>'address',''), address),
      marital_status = coalesce(nullif(d->>'marital_status',''), marital_status), occupation = coalesce(nullif(d->>'occupation',''), occupation), department_ids = case when deps = '{}' then department_ids else deps end, group_id = coalesce(grp, group_id), office_asked = coalesce(ofc, office_asked),
      joined_on = coalesce(nullif(d->>'joined_on','')::date, joined_on), water_baptised = water_baptised or d->>'water_baptised' = 'true', holy_ghost_baptised = holy_ghost_baptised or d->>'holy_ghost_baptised' = 'true',
      emergency_name = coalesce(nullif(d->>'emergency_name',''), emergency_name), emergency_phone = coalesce(nullif(d->>'emergency_phone',''), emergency_phone)
    where id = existing and branch_id = f.branch_id returning id into m;
    if m is null then raise exception 'That member is not in this branch.'; end if;
  end if;
  if f.photo is not null then insert into member_photos (member_id, data) values (m, f.photo) on conflict (member_id) do update set data = excluded.data; end if;
  delete from member_forms where id = form;
  return m;
end $$;

-- Tells the Administrator how many offices are waiting.
create or replace function public.dashboard(b uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare boss boolean := is_leader(); one uuid; out jsonb;
begin
  if my_role() is null then return null; end if;
  one := case when boss then b else my_branch() end;
  out := jsonb_build_object('services', case when one is not null then (select coalesce(jsonb_agg(s order by s.service_date), '[]') from service_list(one, 8) s) end);
  if can('{members}', 1, one) then out := out || jsonb_build_object('members', (select count(*) from members m where m.status = 'active' and (one is null or m.branch_id = one)),
    'new_members', (select count(*) from members m where m.status in ('active','visitor') and m.joined_on >= date_trunc('month', current_date) and (one is null or m.branch_id = one)),
    'birthdays', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', trim(m.first_name || ' ' || m.surname), 'phone', m.phone, 'day', g::date, 'branch_id', m.branch_id) order by g), '[]')
        from generate_series(current_date, current_date + 6, interval '1 day') g join members m on m.status = 'active' and to_char(m.birth_date, 'MMDD') = to_char(g, 'MMDD') where one is null or m.branch_id = one)); end if;
  if can('{forms}', 2, one) then out := out || jsonb_build_object('forms', (select count(*) from member_forms f where one is null or f.branch_id = one)); end if;
  if is_admin() then out := out || jsonb_build_object('offices', (select count(*) from members m where m.office_asked is not null and (one is null or m.branch_id = one))); end if;
  if can('{giving}', 1, one) then out := out || jsonb_build_object('giving_month', (select coalesce(sum(amount), 0) from giving x where cancelled_at is null and paid_on >= date_trunc('month', current_date) and (one is null or x.branch_id = one))); end if;
  if can('{expenses}', 1, one) then out := out || jsonb_build_object('expenses_month', (select coalesce(sum(amount), 0) from expenses x where cancelled_at is null and paid_on >= date_trunc('month', current_date) and (one is null or x.branch_id = one))); end if;
  if can('{welfare}', 1, one) then out := out || jsonb_build_object('welfare_balance', welfare_balance(one)); end if;
  if can('{accounts}', 2, one) then
    out := out || jsonb_build_object('pending', (select count(*) from profiles p where p.status = 'pending' and (boss or p.requested_branch_id = one)));
  end if;
  if boss and one is null then
    out := out || jsonb_build_object('branches', (select coalesce(jsonb_agg(x order by x.name), '[]') from (select br.id, br.name, br.active,
      case when may_all('{members}', 1) then (select count(*) from members m where m.branch_id = br.id and m.status = 'active') end members,
      (select s.service_date from service_list(br.id, 1) s) last_date,
      (select s.men + s.women + s.visitors_men + s.visitors_women + s.visitors_children from service_list(br.id, 1) s) last_total,
      case when may_all('{giving}', 1) then (select coalesce(sum(amount), 0) from giving g where g.branch_id = br.id and cancelled_at is null and paid_on >= date_trunc('month', current_date)) end giving_month,
      case when may_all('{expenses}', 1) then (select coalesce(sum(amount), 0) from expenses e where e.branch_id = br.id and cancelled_at is null and paid_on >= date_trunc('month', current_date)) end expenses_month,
      welfare_balance(br.id) welfare from branches br) x));
  end if;
  return jsonb_strip_nulls(out);
end $$;

commit;

notify pgrst, 'reload schema';
