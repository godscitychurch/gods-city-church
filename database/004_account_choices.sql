-- The Administrator decides what each kind of account can see and do.
-- Run once, after 001 and 002: Supabase > SQL Editor > New query > paste all of this > Run.
-- It works whether or not 003 was run. If you have not run 003, skip it: this replaces it. Do not run 003 after this.
-- It adds one small table and changes rules. No member, attendance or money record is changed or deleted.
--
-- It starts with these choices, and you change them in the app under "What accounts can do":
--   General Overseer       sees everything in every branch, enters nothing
--   Church Administrator   enters members, offerings and money in their branch, and only looks at attendance
--   Attendance recorder    enters attendance in their branch
-- The Administrator can always do everything. Only the Administrator can change the choices, create, rename or close
-- branches, delete members, delete a service with names marked in it, and make an Administrator or General Overseer.

begin;

-- 1. THE CHOICES -----------------------------------------------------------
-- level: 0 no access, 1 see only, 2 see and enter. usual: what "Back to the usual choices" returns to.
create table public.role_access (
  role  text not null check (role in ('overseer','church_admin','attendance')),
  area  text not null check (area in ('attendance','offerings','members','forms','giving','welfare','expenses','cancel','reports','posts','settings','accounts','activity')),
  level int  not null check (level between 0 and 2),
  usual int  not null,
  primary key (role, area),
  check (area not in ('forms','cancel','settings') or level <> 1),
  check (area not in ('reports','activity') or level < 2),
  check (area <> 'posts' or level > 0),
  check (area <> 'accounts' or role <> 'attendance' or level = 0)
);
insert into public.role_access (role, area, level, usual) values
  ('overseer','attendance',1,1), ('church_admin','attendance',1,1), ('attendance','attendance',2,2),
  ('overseer','offerings',1,1), ('church_admin','offerings',2,2), ('attendance','offerings',0,0),
  ('overseer','members',1,1), ('church_admin','members',2,2), ('attendance','members',0,0),
  ('overseer','forms',0,0), ('church_admin','forms',2,2), ('attendance','forms',0,0),
  ('overseer','giving',1,1), ('church_admin','giving',2,2), ('attendance','giving',0,0),
  ('overseer','welfare',1,1), ('church_admin','welfare',2,2), ('attendance','welfare',0,0),
  ('overseer','expenses',1,1), ('church_admin','expenses',2,2), ('attendance','expenses',0,0),
  ('overseer','cancel',0,0), ('church_admin','cancel',2,2), ('attendance','cancel',0,0),
  ('overseer','reports',1,1), ('church_admin','reports',1,1), ('attendance','reports',0,0),
  ('overseer','posts',1,1), ('church_admin','posts',2,2), ('attendance','posts',1,1),
  ('overseer','settings',0,0), ('church_admin','settings',2,2), ('attendance','settings',0,0),
  ('overseer','accounts',1,1), ('church_admin','accounts',0,0), ('attendance','accounts',0,0),
  ('overseer','activity',1,1), ('church_admin','activity',1,1), ('attendance','activity',0,0);

alter table public.role_access enable row level security;
revoke all on public.role_access from public, anon, authenticated;
grant select on public.role_access to authenticated;
create policy "read" on public.role_access for select to authenticated using ((select is_admin()));

-- May this person do this in every branch? Yes for the Administrator, and for the General Overseer where it was chosen.
create function public.may_all(areas text[], needed int) returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select is_admin() or (coalesce(my_role() = 'overseer', false) and exists (select 1 from role_access where role = 'overseer' and area = any(areas) and level >= needed)) $$;

-- The one branch where this person may do this. Empty when they may not.
create function public.may_branch(areas text[], needed int) returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select p.branch_id from profiles p where p.id = auth.uid() and p.status = 'approved' and p.role in ('church_admin','attendance')
     and exists (select 1 from role_access a where a.role = p.role and a.area = any(areas) and a.level >= needed) $$;

create function public.can(areas text[], needed int, b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select may_all(areas, needed) or coalesce(b = may_branch(areas, needed), false) $$;

-- Saves the choices. choices looks like {"church_admin": {"expenses": 1}}. Every change goes to the activity log.
create function public.set_access(choices jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare c record; was jsonb := (select jsonb_object_agg(role || ' ' || area, level) from role_access);
begin
  if not is_admin() then raise exception 'Only the administrator can change what accounts can do.'; end if;
  for c in select r.key as role, a.key as area, a.value::int as level from jsonb_each(choices) r, jsonb_each_text(r.value) a loop
    update role_access x set level = c.level where x.role = c.role and x.area = c.area;
    if not found then raise exception 'Unknown choice.'; end if;
  end loop;
  -- Offerings are recorded on the attendance page, and forms are checked against the members' list.
  update role_access x set level = 0 where x.level > 0 and ((x.area = 'offerings' and exists (select 1 from role_access y where y.role = x.role and y.area = 'attendance' and y.level = 0))
    or (x.area = 'forms' and exists (select 1 from role_access y where y.role = x.role and y.area = 'members' and y.level = 0)));
  insert into activity_log (who, action, about) select auth.uid(), 'changed what accounts can do',
    replace(x.role, '_', ' ') || ', ' || x.area || ': ' || case x.level when 0 then 'no access' when 1 then 'see only' else 'see and enter' end
    from role_access x where x.level <> (was->>(x.role || ' ' || x.area))::int order by 3;
end $$;

revoke all on function public.may_all(text[],int), public.may_branch(text[],int), public.can(text[],int,uuid), public.set_access(jsonb) from public, anon, authenticated;
grant execute on function public.may_all(text[],int), public.may_branch(text[],int), public.can(text[],int,uuid), public.set_access(jsonb) to authenticated;

-- 2. THE ACTIONS AND FIGURES -----------------------------------------------

create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email, 'status', p.status,
    'role', p.role, 'branch_id', p.branch_id, 'requested_role', p.requested_role, 'requested_branch', b.name,
    'access', (select jsonb_object_agg(a.area, a.level) from role_access a where a.role = p.role and p.status = 'approved'))
  from profiles p left join branches b on b.id = p.requested_branch_id where p.id = auth.uid()
$$;

create or replace function public.guard_branch() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not is_admin() and (new.name <> old.name or new.active <> old.active) then raise exception 'Only the administrator can rename or close a branch.'; end if;
  if auth.uid() is not null and (new.address, new.phone) is distinct from (old.address, old.phone) and not can('{settings}', 2, new.id) then raise exception 'Your account does not have access to do this.'; end if;
  if auth.uid() is not null and new.form_open <> old.form_open and not can('{forms}', 2, new.id) then raise exception 'Your account does not have access to do this.'; end if;
  return new;
end $$;

create or replace function public.set_account(account uuid, new_status text, new_role text, new_branch uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old profiles; mine uuid := may_branch('{accounts}', 2);
begin
  if not may_all('{accounts}', 2) and mine is null then raise exception 'Your account does not have access to do this.'; end if;
  if account = auth.uid() then raise exception 'You cannot change your own account.'; end if;
  select * into old from profiles where id = account for update;
  if not found then raise exception 'Account not found.'; end if;
  if not is_admin() and (old.role in ('admin','overseer') or new_role in ('admin','overseer')) then
    raise exception 'Only the administrator can give or change this kind of account.';
  end if;
  -- Someone who belongs to one branch can only deal with people of that branch.
  if mine is not null and (new_branch is distinct from mine or case when old.status = 'pending' then old.requested_branch_id else old.branch_id end is distinct from mine) then
    raise exception 'You do not have access to this branch.';
  end if;
  if new_status = 'approved' and new_role in ('church_admin','attendance') and new_branch is null then raise exception 'Choose the branch for this account.'; end if;
  update profiles set status = new_status, role = new_role, branch_id = case when new_role in ('church_admin','attendance') then new_branch end,
    decided_by = auth.uid(), decided_at = now() where id = account;
end $$;

create or replace function public.new_form_link(b uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not can('{forms}', 2, b) then raise exception 'You do not have access to this branch.'; end if;
  update branches set form_code = substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20) where id = b;
end $$;

create or replace function public.accept_form(form uuid, existing uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare f member_forms; d jsonb; m uuid; dep uuid;
begin
  select * into f from member_forms where id = form for update;
  if not found then raise exception 'This form has already been dealt with.'; end if;
  if not can('{forms}', 2, f.branch_id) then raise exception 'You do not have access to this branch.'; end if;
  d := f.details;
  select id into dep from departments where id::text = d->>'department_id' and branch_id = f.branch_id;
  if existing is null then
    insert into members (branch_id, first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_id, joined_on, water_baptised, holy_ghost_baptised, emergency_name, emergency_phone)
    values (f.branch_id, d->>'first_name', d->>'surname', d->>'other_names', d->>'sex', nullif(d->>'birth_date','')::date, d->>'phone', d->>'whatsapp', d->>'address', d->>'marital_status', d->>'occupation', dep,
      nullif(d->>'joined_on','')::date, d->>'water_baptised' = 'true', d->>'holy_ghost_baptised' = 'true', d->>'emergency_name', d->>'emergency_phone') returning id into m;
  else
    -- An empty answer never wipes out what the church already has.
    update members set first_name = d->>'first_name', surname = d->>'surname', other_names = coalesce(nullif(d->>'other_names',''), other_names), sex = d->>'sex',
      birth_date = coalesce(nullif(d->>'birth_date','')::date, birth_date), phone = d->>'phone', whatsapp = coalesce(nullif(d->>'whatsapp',''), whatsapp), address = coalesce(nullif(d->>'address',''), address),
      marital_status = coalesce(nullif(d->>'marital_status',''), marital_status), occupation = coalesce(nullif(d->>'occupation',''), occupation), department_id = coalesce(dep, department_id),
      joined_on = coalesce(nullif(d->>'joined_on','')::date, joined_on), water_baptised = water_baptised or d->>'water_baptised' = 'true', holy_ghost_baptised = holy_ghost_baptised or d->>'holy_ghost_baptised' = 'true',
      emergency_name = coalesce(nullif(d->>'emergency_name',''), emergency_name), emergency_phone = coalesce(nullif(d->>'emergency_phone',''), emergency_phone)
    where id = existing and branch_id = f.branch_id returning id into m;
    if m is null then raise exception 'That member is not in this branch.'; end if;
  end if;
  if f.photo is not null then insert into member_photos (member_id, data) values (m, f.photo) on conflict (member_id) do update set data = excluded.data; end if;
  delete from member_forms where id = form;
  return m;
end $$;

create or replace function public.people(b uuid default null) returns table (id uuid, branch_id uuid, member_no int, name text, sex text, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.branch_id, m.member_no, trim(m.surname || ' ' || m.first_name || ' ' || m.other_names), m.sex, m.status from members m
  where ((select may_all('{attendance,members,forms,giving,welfare}', 1)) or m.branch_id = (select may_branch('{attendance,members,forms,giving,welfare}', 1))) and (b is null or m.branch_id = b) order by 4, 1
$$;

create or replace function public.service_list(b uuid default null, how_many int default 60) returns table
  (id uuid, branch_id uuid, service_date date, kind text, title text, visitors_men int, visitors_women int, visitors_children int, men bigint, women bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.branch_id, s.service_date, s.kind, s.title, s.visitors_men, s.visitors_women, s.visitors_children,
    count(m.id) filter (where m.sex = 'male'), count(m.id) filter (where m.sex = 'female')
  from services s left join attendance a on a.service_id = s.id left join members m on m.id = a.member_id
  where ((select may_all('{attendance}', 1)) or s.branch_id = (select may_branch('{attendance}', 1))) and (b is null or s.branch_id = b)
  group by s.id order by s.service_date desc, s.created_at desc limit least(how_many, 500)
$$;

create or replace function public.absent_members(b uuid default null, last_sundays int default 3) returns table
  (id uuid, branch_id uuid, member_no int, name text, phone text, last_seen date)
language sql stable security definer set search_path = public, pg_temp as $$
  with ranked as (select s.id, s.branch_id, s.service_date, row_number() over (partition by s.branch_id order by s.service_date desc) as place
      from services s where s.kind = 'sunday' and exists (select 1 from attendance a where a.service_id = s.id)),
    recent as (select * from ranked where place <= greatest(last_sundays, 1))
  select m.id, m.branch_id, m.member_no, trim(m.surname || ' ' || m.first_name || ' ' || m.other_names),
    case when can('{members}', 1, m.branch_id) then m.phone else '' end,
    (select max(s.service_date) from attendance a join services s on s.id = a.service_id where a.member_id = m.id)
  from members m
  where ((select may_all('{attendance}', 1)) or m.branch_id = (select may_branch('{attendance}', 1))) and (b is null or m.branch_id = b) and m.status = 'active'
    and (select count(*) from recent r where r.branch_id = m.branch_id) >= last_sundays
    and m.created_at::date <= (select min(r.service_date) from recent r where r.branch_id = m.branch_id)
    and not exists (select 1 from attendance a join recent r on r.id = a.service_id where a.member_id = m.id)
  order by 6 nulls first, 4
$$;

create or replace function public.year_grid(source text, y int, b uuid default null) returns table (id uuid, branch_id uuid, member_no int, name text, months numeric[], total numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with paid as (
    select member_id, for_month, amount from giving where source = 'tithe' and kind = 'tithe' and cancelled_at is null
    union all
    select member_id, coalesce(for_month, date_trunc('month', paid_on)::date), amount from welfare
      where source = 'welfare' and kind = 'contribution' and cancelled_at is null and member_id is not null
  ), yearly as materialized (select member_id, extract(month from for_month)::int mo, sum(amount) amt from paid where extract(year from for_month) = y group by 1, 2),
  sums as (select member_id, sum(amt) total, array_agg(mo) mos, array_agg(amt) amts from yearly group by 1)
  select m.id, m.branch_id, m.member_no, trim(m.surname || ' ' || m.first_name || ' ' || m.other_names),
    (select array_agg(coalesce(s.amts[array_position(s.mos, g)], 0) order by g) from generate_series(1, 12) g), coalesce(s.total, 0)
  from members m left join sums s on s.member_id = m.id
  where ((source = 'tithe' and ((select may_all('{giving}', 1)) or m.branch_id = (select may_branch('{giving}', 1))))
      or (source = 'welfare' and ((select may_all('{welfare}', 1)) or m.branch_id = (select may_branch('{welfare}', 1))))) and (b is null or m.branch_id = b) and (m.status = 'active' or s.total > 0)
  order by 4, 1
$$;

create or replace function public.welfare_balance(b uuid default null) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select case when may_all('{welfare}', 1) or may_branch('{welfare}', 1) is not null then
    coalesce((select sum(case kind when 'contribution' then amount else -amount end) from welfare w
      where cancelled_at is null and (may_all('{welfare}', 1) or w.branch_id = may_branch('{welfare}', 1)) and (b is null or w.branch_id = b)), 0) end
$$;

create or replace function public.finance_summary(from_date date, to_date date, b uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare one uuid := case when may_all('{reports}', 1) then b else may_branch('{reports}', 1) end;
begin
  if not may_all('{reports}', 1) and (one is null or b is distinct from one and b is not null) then raise exception 'You do not have access to these financial reports.'; end if;
  return (with g as (select * from giving where cancelled_at is null and paid_on <= to_date and (one is null or branch_id = one)),
    e as (select * from expenses where cancelled_at is null and paid_on <= to_date and (one is null or branch_id = one)),
    w as (select *, case kind when 'contribution' then amount else -amount end as signed from welfare where cancelled_at is null and paid_on <= to_date and (one is null or branch_id = one))
  select jsonb_build_object(
    'brought_forward', (select coalesce(sum(amount),0) from g where paid_on < from_date) - (select coalesce(sum(amount),0) from e where paid_on < from_date),
    'income', (select coalesce(jsonb_agg(x order by x.total desc), '[]') from (select kind as label, sum(amount) total from g where paid_on >= from_date group by 1) x),
    'expenses', (select coalesce(jsonb_agg(x order by x.total desc), '[]') from (select category as label, sum(amount) total from e where paid_on >= from_date group by 1) x),
    'methods', (select coalesce(jsonb_agg(x order by x.total desc), '[]') from (select method as label, sum(amount) total from g where paid_on >= from_date group by 1) x),
    'months', (select coalesce(jsonb_agg(x order by x.month), '[]') from (select to_char(d, 'YYYY-MM') as month, sum(i) income, sum(o) expenses from (
        select paid_on d, amount i, 0 o from g where paid_on >= from_date union all select paid_on, 0, amount from e where paid_on >= from_date) t group by 1) x),
    'branches', (select coalesce(jsonb_agg(x order by x.name), '[]') from (select br.name, (select coalesce(sum(amount),0) from g where g.branch_id = br.id and paid_on >= from_date) income,
        (select coalesce(sum(amount),0) from e where e.branch_id = br.id and paid_on >= from_date) expenses from branches br where one is null) x),
    'welfare', (select jsonb_build_object('brought_forward', coalesce(sum(signed) filter (where paid_on < from_date), 0),
        'contributions', coalesce(sum(amount) filter (where kind = 'contribution' and paid_on >= from_date), 0),
        'support', coalesce(sum(amount) filter (where kind = 'support' and paid_on >= from_date), 0)) from w)));
end $$;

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

create or replace function public.cancel_entry(book text, entry uuid, reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; in_service boolean := false;
begin
  if length(trim(coalesce(reason, ''))) < 3 then raise exception 'Write the reason for cancelling.'; end if;
  if book not in ('giving','welfare','expenses') then raise exception 'Unknown record.'; end if;
  execute format('select branch_id from %I where id = $1', book) into b using entry;
  if book = 'giving' then select service_id is not null into in_service from giving where id = entry; end if;
  -- They must be allowed to cancel, and to see the record.
  if b is null or not can('{cancel}', 2, b) or not (can(array[book], 1, b) or (in_service and can('{offerings}', 1, b))) then raise exception 'You do not have access to cancel this.'; end if;
  execute format('update %I set cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 where id = $1 and cancelled_at is null returning branch_id', book) into b using entry, auth.uid(), trim(reason);
  if b is null then raise exception 'This entry was already cancelled.'; end if;
end $$;

-- 3. THE LOCKS ON EACH TABLE ----------------------------------------------

drop policy if exists "change" on public.branches;
create policy "change" on public.branches for update to authenticated using ((select may_all('{settings,forms}', 2)) or id = (select may_branch('{settings,forms}', 2))) with check ((select may_all('{settings,forms}', 2)) or id = (select may_branch('{settings,forms}', 2)));
drop policy if exists "add" on public.departments;
create policy "add" on public.departments for insert to authenticated with check ((select may_all('{settings}', 2)) or branch_id = (select may_branch('{settings}', 2)));
drop policy if exists "change" on public.departments;
create policy "change" on public.departments for update to authenticated using ((select may_all('{settings}', 2)) or branch_id = (select may_branch('{settings}', 2))) with check ((select may_all('{settings}', 2)) or branch_id = (select may_branch('{settings}', 2)));
drop policy if exists "read" on public.profiles;
create policy "read" on public.profiles for select to authenticated using (id = (select auth.uid()) or (select may_all('{accounts}', 1)) or case when status = 'pending' then requested_branch_id else branch_id end = (select may_branch('{accounts}', 1)));
drop policy if exists "read" on public.members;
create policy "read" on public.members for select to authenticated using ((select may_all('{members}', 1)) or branch_id = (select may_branch('{members}', 1)));
drop policy if exists "add" on public.members;
create policy "add" on public.members for insert to authenticated with check ((select may_all('{members}', 2)) or branch_id = (select may_branch('{members}', 2)));
drop policy if exists "change" on public.members;
create policy "change" on public.members for update to authenticated using ((select may_all('{members}', 2)) or branch_id = (select may_branch('{members}', 2))) with check ((select may_all('{members}', 2)) or branch_id = (select may_branch('{members}', 2)));
drop policy if exists "all" on public.member_photos;
drop policy if exists "read" on public.member_photos;
create policy "read" on public.member_photos for select to authenticated using (exists (select 1 from public.members m where m.id = member_id));
drop policy if exists "add" on public.member_photos;
create policy "add" on public.member_photos for insert to authenticated with check (exists (select 1 from public.members m where m.id = member_id and ((select may_all('{members}', 2)) or m.branch_id = (select may_branch('{members}', 2)))));
drop policy if exists "change" on public.member_photos;
create policy "change" on public.member_photos for update to authenticated using (exists (select 1 from public.members m where m.id = member_id and ((select may_all('{members}', 2)) or m.branch_id = (select may_branch('{members}', 2))))) with check (exists (select 1 from public.members m where m.id = member_id and ((select may_all('{members}', 2)) or m.branch_id = (select may_branch('{members}', 2)))));
drop policy if exists "remove" on public.member_photos;
create policy "remove" on public.member_photos for delete to authenticated using (exists (select 1 from public.members m where m.id = member_id and ((select may_all('{members}', 2)) or m.branch_id = (select may_branch('{members}', 2)))));
drop policy if exists "read" on public.member_forms;
create policy "read" on public.member_forms for select to authenticated using ((select may_all('{forms}', 2)) or branch_id = (select may_branch('{forms}', 2)));
drop policy if exists "refuse" on public.member_forms;
create policy "refuse" on public.member_forms for delete to authenticated using ((select may_all('{forms}', 2)) or branch_id = (select may_branch('{forms}', 2)));
drop policy if exists "read" on public.services;
create policy "read" on public.services for select to authenticated using ((select may_all('{attendance}', 1)) or branch_id = (select may_branch('{attendance}', 1)));
drop policy if exists "add" on public.services;
create policy "add" on public.services for insert to authenticated with check ((select may_all('{attendance}', 2)) or branch_id = (select may_branch('{attendance}', 2)));
drop policy if exists "change" on public.services;
create policy "change" on public.services for update to authenticated using ((select may_all('{attendance}', 2)) or branch_id = (select may_branch('{attendance}', 2))) with check ((select may_all('{attendance}', 2)) or branch_id = (select may_branch('{attendance}', 2)));
drop policy if exists "delete" on public.services;
create policy "delete" on public.services for delete to authenticated using ((select is_admin()) or (((select may_all('{attendance}', 2)) or branch_id = (select may_branch('{attendance}', 2))) and not exists (select 1 from public.attendance a where a.service_id = services.id)));
drop policy if exists "read" on public.attendance;
create policy "read" on public.attendance for select to authenticated using ((select may_all('{attendance}', 1)) or branch_id = (select may_branch('{attendance}', 1)));
drop policy if exists "mark" on public.attendance;
create policy "mark" on public.attendance for insert to authenticated with check ((select may_all('{attendance}', 2)) or branch_id = (select may_branch('{attendance}', 2)));
drop policy if exists "unmark" on public.attendance;
create policy "unmark" on public.attendance for delete to authenticated using ((select may_all('{attendance}', 2)) or branch_id = (select may_branch('{attendance}', 2)));
-- An offering taken in a service follows the choice for offerings. Everything else follows the choice for tithes and giving.
drop policy if exists "read" on public.giving;
create policy "read" on public.giving for select to authenticated using (((select may_all('{giving}', 1)) or branch_id = (select may_branch('{giving}', 1))) or (service_id is not null and ((select may_all('{offerings}', 1)) or branch_id = (select may_branch('{offerings}', 1)))));
drop policy if exists "add" on public.giving;
create policy "add" on public.giving for insert to authenticated with check ((service_id is null and ((select may_all('{giving}', 2)) or branch_id = (select may_branch('{giving}', 2)))) or (service_id is not null and ((select may_all('{offerings}', 2)) or branch_id = (select may_branch('{offerings}', 2)))));
drop policy if exists "read" on public.welfare;
create policy "read" on public.welfare for select to authenticated using ((select may_all('{welfare}', 1)) or branch_id = (select may_branch('{welfare}', 1)));
drop policy if exists "add" on public.welfare;
create policy "add" on public.welfare for insert to authenticated with check ((select may_all('{welfare}', 2)) or branch_id = (select may_branch('{welfare}', 2)));
drop policy if exists "read" on public.expenses;
create policy "read" on public.expenses for select to authenticated using ((select may_all('{expenses}', 1)) or branch_id = (select may_branch('{expenses}', 1)));
drop policy if exists "add" on public.expenses;
create policy "add" on public.expenses for insert to authenticated with check ((select may_all('{expenses}', 2)) or branch_id = (select may_branch('{expenses}', 2)));
drop policy if exists "add" on public.posts;
create policy "add" on public.posts for insert to authenticated with check ((select may_all('{posts}', 2)) or branch_id = (select may_branch('{posts}', 2)));
drop policy if exists "delete" on public.posts;
create policy "delete" on public.posts for delete to authenticated using ((select may_all('{posts}', 2)) or branch_id = (select may_branch('{posts}', 2)));
drop policy if exists "read" on public.activity_log;
create policy "read" on public.activity_log for select to authenticated using ((select may_all('{activity}', 1)) or branch_id = (select may_branch('{activity}', 1)));

-- These older helpers are no longer used.
drop function if exists public.can_change(uuid);
drop function if exists public.marking_branch();
drop function public.can_manage(uuid);
drop function public.managed_branch();

commit;

notify pgrst, 'reload schema';
