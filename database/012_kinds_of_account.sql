-- The Administrator can create other kinds of account, such as a Treasurer, and choose what each one can see and do.
-- Run once, after 009 (and 011, if you use Google Drive for photos): Supabase > SQL Editor > New query > paste all of this > Run.
-- The four kinds you have now, their choices and everyone's account stay as they are. Nothing is deleted.

begin;

-- 1. THE KINDS -------------------------------------------------------------
create table public.account_kinds (
  id           text primary key,
  name         text not null check (length(trim(name)) between 3 and 40),
  every_branch boolean not null, -- works in every branch, like the General Overseer, or in one branch only
  built_in     boolean not null default false,
  created_at   timestamptz not null default now()
);
create unique index account_kinds_name on public.account_kinds (lower(trim(name)));
insert into public.account_kinds (id, name, every_branch, built_in) values
  ('admin','Administrator',true,true), ('overseer','General Overseer',true,true), ('church_admin','Church Administrator',false,true), ('attendance','Attendance recorder',false,true);
alter table public.account_kinds enable row level security;
revoke all on public.account_kinds from public, anon, authenticated;

-- An account and a choice must belong to a real kind. set_account() checks that an account of one branch has its branch.
alter table public.profiles drop constraint profiles_role_check, drop constraint profiles_check, add constraint profiles_kind foreign key (role) references public.account_kinds (id);
alter table public.role_access drop constraint role_access_role_check, add constraint role_access_kind foreign key (role) references public.account_kinds (id) on delete cascade, add constraint role_access_not_admin check (role <> 'admin');

-- The names, for the sign-up page and for everyone's screens. It shows no person and no choice.
create function public.kinds() returns table (id text, name text, every_branch boolean, built_in boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select k.id, k.name, k.every_branch, k.built_in from account_kinds k where k.id <> 'admin' order by not k.built_in, k.created_at, k.every_branch, k.name desc
$$;

-- Creates a kind. It starts with the choices of the kind given in copy_from, or with nothing.
create function public.add_kind(new_name text, works_everywhere boolean, copy_from text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare made text := 'k_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
begin
  if not is_admin() then raise exception 'Only the administrator can create a kind of account.'; end if;
  if length(trim(coalesce(new_name, ''))) not between 3 and 40 then raise exception 'Write a name of 3 to 40 letters.'; end if;
  if exists (select 1 from account_kinds k where lower(trim(k.name)) = lower(trim(new_name))) then raise exception 'There is already a kind of account with this name.'; end if;
  if (select count(*) from account_kinds) >= 24 then raise exception 'That is enough kinds of account. Remove one you do not use first.'; end if;
  if copy_from is not null and not exists (select 1 from role_access where role = copy_from) then raise exception 'Choose where to start from.'; end if;
  insert into account_kinds (id, name, every_branch) values (made, trim(new_name), coalesce(works_everywhere, false));
  insert into role_access (role, area, level, usual) select made, a.area, x.start, x.start from role_access a,
    lateral (select case when copy_from is not null then a.level when a.area = 'posts' then 1 else 0 end as start) x where a.role = coalesce(copy_from, 'attendance');
  insert into activity_log (who, action, about) values (auth.uid(), 'created kind of account', trim(new_name));
  return made;
end $$;

create function public.rename_kind(kind text, new_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare was text := (select name from account_kinds where id = kind and not built_in);
begin
  if not is_admin() then raise exception 'Only the administrator can do this.'; end if;
  if was is null then raise exception 'This kind of account cannot be changed.'; end if;
  if length(trim(coalesce(new_name, ''))) not between 3 and 40 then raise exception 'Write a name of 3 to 40 letters.'; end if;
  if exists (select 1 from account_kinds k where k.id <> kind and lower(trim(k.name)) = lower(trim(new_name))) then raise exception 'There is already a kind of account with this name.'; end if;
  update account_kinds set name = trim(new_name) where id = kind;
  insert into activity_log (who, action, about) values (auth.uid(), 'renamed kind of account', was || ' to ' || trim(new_name));
end $$;

-- A kind can go only when no active account uses it. Stopped accounts stay stopped.
create function public.remove_kind(kind text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare was text := (select name from account_kinds where id = kind and not built_in); n int;
begin
  if not is_admin() then raise exception 'Only the administrator can do this.'; end if;
  if was is null then raise exception 'This kind of account cannot be removed.'; end if;
  perform 1 from account_kinds where id = kind for update;
  select count(*) into n from profiles where role = kind and status = 'approved';
  if n > 0 then raise exception 'People still use this kind of account: %. Give them another kind under Accounts first, or stop their accounts.', n; end if;
  update profiles set role = 'attendance' where role = kind;
  update profiles set requested_role = 'attendance' where requested_role = kind;
  delete from account_kinds where id = kind;
  insert into activity_log (who, action, about) values (auth.uid(), 'removed kind of account', was);
end $$;

-- 2. THE RULES NOW ASK WHERE A KIND WORKS, NOT WHAT IT IS CALLED ----------
create or replace function public.is_leader() returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from profiles p join account_kinds k on k.id = p.role where p.id = auth.uid() and p.status = 'approved' and k.every_branch) $$;

create or replace function public.my_branch() returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select p.branch_id from profiles p join account_kinds k on k.id = p.role where p.id = auth.uid() and p.status = 'approved' and not k.every_branch $$;

create or replace function public.may_all(areas text[], needed int) returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select is_admin() or exists (select 1 from profiles p join account_kinds k on k.id = p.role join role_access a on a.role = p.role
     where p.id = auth.uid() and p.status = 'approved' and k.every_branch and a.area = any(areas) and a.level >= needed) $$;

create or replace function public.may_branch(areas text[], needed int) returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select p.branch_id from profiles p join account_kinds k on k.id = p.role where p.id = auth.uid() and p.status = 'approved' and not k.every_branch
     and exists (select 1 from role_access a where a.role = p.role and a.area = any(areas) and a.level >= needed) $$;

create or replace function public.my_access()
 returns jsonb
 language sql
 stable security definer
 set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email, 'status', p.status,
    'role', p.role, 'branch_id', p.branch_id, 'requested_role', p.requested_role, 'requested_branch', b.name,
    'kind', k.name, 'every_branch', k.every_branch, 'requested_kind', (select name from account_kinds where id = p.requested_role),
    'access', (select jsonb_object_agg(a.area, a.level) from role_access a where a.role = p.role and p.status = 'approved'))
  from profiles p join account_kinds k on k.id = p.role left join branches b on b.id = p.requested_branch_id where p.id = auth.uid()
$$;

create or replace function public.on_sign_up()
 returns trigger
 language plpgsql
 security definer
 set search_path = public, pg_temp as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); b uuid;
begin
  select id into b from branches where id::text = m->>'branch_id' and active;
  insert into profiles (id, full_name, phone, email, requested_role, requested_branch_id)
  values (new.id, coalesce(nullif(left(trim(m->>'full_name'), 120), ''), 'No name given'), left(coalesce(m->>'phone', ''), 30), coalesce(new.email, ''),
    coalesce((select id from account_kinds where id = m->>'role' and id <> 'admin'), 'attendance'), b);
  return new;
end $$;

create or replace function public.set_account(account uuid, new_status text, new_role text, new_branch uuid)
 returns void
 language plpgsql
 security definer
 set search_path = public, pg_temp as $$
declare old profiles; kind account_kinds; mine uuid := may_branch('{accounts}', 2);
begin
  if not may_all('{accounts}', 2) and mine is null then raise exception 'Your account does not have access to do this.'; end if;
  if account = auth.uid() then raise exception 'You cannot change your own account.'; end if;
  select * into old from profiles where id = account for update;
  if not found then raise exception 'Account not found.'; end if;
  select * into kind from account_kinds where id = new_role;
  if not found then raise exception 'Choose the kind of account.'; end if;
  -- Others deal only with Church Administrators and attendance recorders.
  if not is_admin() and (old.role not in ('church_admin','attendance') or new_role not in ('church_admin','attendance')) then
    raise exception 'Only the administrator can give or change this kind of account.';
  end if;
  -- Someone who belongs to one branch can only deal with people of that branch.
  if mine is not null and (new_branch is distinct from mine or case when old.status = 'pending' then old.requested_branch_id else old.branch_id end is distinct from mine) then
    raise exception 'You do not have access to this branch.';
  end if;
  if new_status = 'approved' and not kind.every_branch and new_branch is null then raise exception 'Choose the branch for this account.'; end if;
  update profiles set status = new_status, role = new_role, branch_id = case when not kind.every_branch then new_branch end,
    decided_by = auth.uid(), decided_at = now() where id = account;
end $$;

create or replace function public.staff_names()
 returns TABLE(id uuid, full_name text)
 language sql
 stable security definer
 set search_path = public, pg_temp as $$
  select p.id, p.full_name from profiles p where p.status <> 'pending' and (is_leader() or (my_role() is not null and (p.role in (select k.id from account_kinds k where k.every_branch) or p.branch_id = my_branch())))
$$;

create or replace function public.log_activity()
 returns trigger
 language plpgsql
 security definer
 set search_path = public, pg_temp as $$
declare r jsonb := to_jsonb(coalesce(new, old)); o jsonb := to_jsonb(old); what text; act text; who_for text; b uuid := (r->>'branch_id')::uuid;
begin
  if tg_table_name in ('giving','welfare','expenses') then
    who_for := coalesce((select surname || ' ' || first_name from members where id = (r->>'member_id')::uuid), nullif(r->>'person_name',''), 'no name');
    act := case when tg_op = 'INSERT' then 'recorded' else 'cancelled' end;
    what := tg_table_name || ' no. ' || (r->>'number') || ', ' || coalesce(r->>'kind', r->>'category') || ', GHS ' || (r->>'amount') || ', ' || who_for
      || case when tg_op = 'UPDATE' then '. Reason: ' || coalesce(r->>'cancel_reason','') else '' end;
  elsif tg_table_name = 'profiles' then
    if o->>'status' is not distinct from r->>'status' and o->>'role' is not distinct from r->>'role' and o->>'branch_id' is not distinct from r->>'branch_id' then return null; end if;
    act := 'changed account'; what := (r->>'full_name') || ': ' || (r->>'status') || ', ' || coalesce((select name from account_kinds where id = r->>'role'), r->>'role') || coalesce(', ' || (select name from branches where id = b), '');
  elsif tg_table_name = 'members' then
    act := case tg_op when 'INSERT' then 'added member' when 'DELETE' then 'deleted member' else 'changed member' end; what := (r->>'surname') || ' ' || (r->>'first_name');
  elsif tg_table_name = 'branches' then
    b := (r->>'id')::uuid; act := case when tg_op = 'INSERT' then 'created branch' else 'changed branch' end; what := r->>'name';
  else act := 'deleted service'; what := (r->>'kind') || ' service of ' || (r->>'service_date'); end if;
  insert into activity_log (branch_id, who, action, about) values (b, auth.uid(), act, what);
  return null;
end $$;

create or replace function public.set_access(choices jsonb)
 returns void
 language plpgsql
 security definer
 set search_path = public, pg_temp as $$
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
    (select name from account_kinds where id = x.role) || ', ' || x.area || ': ' || case x.level when 0 then 'no access' when 1 then 'see only' else 'see and enter' end
    from role_access x where x.level <> (was->>(x.role || ' ' || x.area))::int order by 3;
end $$;

revoke all on function public.kinds(), public.add_kind(text, boolean, text), public.rename_kind(text, text), public.remove_kind(text) from public, anon, authenticated;
grant execute on function public.kinds() to anon, authenticated;
grant execute on function public.add_kind(text, boolean, text), public.rename_kind(text, text), public.remove_kind(text) to authenticated;

commit;

notify pgrst, 'reload schema';
