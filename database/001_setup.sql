-- God's City Ministry International: church app database
-- Run once, in a NEW Supabase project (never in the school's project).
-- Supabase > SQL Editor > New query > paste all of this > Run.
-- It either finishes completely or changes nothing.
--
-- Four kinds of account:
--   admin         the app's owner: everything, in every branch
--   overseer      General Overseer: sees and records everything in every branch
--   church_admin  Church Administrator: everything inside ONE branch
--   attendance    Attendance recorder: attendance inside ONE branch, nothing else

begin;

-- 1. TABLES ---------------------------------------------------------------

create table public.branches (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (length(trim(name)) between 2 and 60),
  code       text not null unique check (code ~ '^[A-Z0-9]{2,6}$'),          -- starts member and receipt numbers
  address    text not null default '',
  phone      text not null default '',
  active     boolean not null default true,
  form_code  text not null unique default substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20), -- the secret part of the members' form link
  form_open  boolean not null default true,
  created_at timestamptz not null default now()
);

-- The last number used in each branch, so every branch counts from 1 on its own.
create table public.counters (
  branch_id uuid not null references public.branches(id),
  book      text not null,
  last      int not null,
  primary key (branch_id, book)
);

create table public.departments (
  id        uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  name      text not null check (length(trim(name)) between 2 and 60),
  active    boolean not null default true,
  unique (branch_id, name), unique (branch_id, id)
);

-- One row per sign-in account. New accounts always start as "pending".
create table public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  full_name           text not null,
  phone               text not null default '',
  email               text not null default '',
  status              text not null default 'pending' check (status in ('pending','approved','rejected','stopped')),
  role                text not null default 'attendance' check (role in ('admin','overseer','church_admin','attendance')),
  branch_id           uuid references public.branches(id),
  requested_role      text not null default 'attendance',
  requested_branch_id uuid references public.branches(id),
  decided_by          uuid,
  decided_at          timestamptz,
  created_at          timestamptz not null default now(),
  check (status <> 'approved' or role in ('admin','overseer') or branch_id is not null)
);

create table public.members (
  id                  uuid primary key default gen_random_uuid(),
  branch_id           uuid not null references public.branches(id),
  member_no           int not null,
  first_name          text not null check (length(trim(first_name)) between 1 and 60),
  surname             text not null check (length(trim(surname)) between 1 and 60),
  other_names         text not null default '',
  sex                 text not null check (sex in ('male','female')),
  birth_date          date check (birth_date between '1900-01-01' and current_date),
  phone               text not null default '',
  whatsapp            text not null default '',
  address             text not null default '',
  marital_status      text not null default '' check (marital_status in ('','single','married','widowed','divorced')),
  occupation          text not null default '',
  department_id       uuid,
  joined_on           date,
  water_baptised      boolean not null default false,
  holy_ghost_baptised boolean not null default false,
  status              text not null default 'active' check (status in ('active','visitor','moved','deceased')),
  emergency_name      text not null default '',
  emergency_phone     text not null default '',
  notes               text not null default '',
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now(),
  unique (branch_id, member_no), unique (branch_id, id),
  foreign key (branch_id, department_id) references public.departments(branch_id, id)
);
create table public.member_photos (
  member_id uuid primary key references public.members(id) on delete cascade,
  data      text not null check (data like 'data:image/jpeg;base64,%' and length(data) < 150000)
);

-- What people send through the members' form. It waits here until the branch checks it.
create table public.member_forms (
  id        uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  details   jsonb not null,
  photo     text check (photo like 'data:image/jpeg;base64,%' and length(photo) < 70000),
  sent_at   timestamptz not null default now()
);
create index on public.member_forms (branch_id, sent_at);

create table public.services (
  id                uuid primary key default gen_random_uuid(),
  branch_id         uuid not null references public.branches(id),
  service_date      date not null default current_date check (service_date between '2000-01-01' and current_date + 1),
  kind              text not null check (kind in ('sunday','midweek','prayer','special')),
  title             text not null default '',
  visitors_men      int not null default 0 check (visitors_men between 0 and 20000),
  visitors_women    int not null default 0 check (visitors_women between 0 and 20000),
  visitors_children int not null default 0 check (visitors_children between 0 and 20000),
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now(),
  unique (branch_id, service_date, kind, title), unique (branch_id, id)
);
-- branch_id is here twice over: a member can only be marked in a service of their own branch.
create table public.attendance (
  branch_id  uuid not null,
  service_id uuid not null,
  member_id  uuid not null,
  marked_by  uuid default auth.uid(),
  marked_at  timestamptz not null default now(),
  primary key (service_id, member_id),
  foreign key (branch_id, service_id) references public.services(branch_id, id) on delete cascade,
  foreign key (branch_id, member_id) references public.members(branch_id, id) on delete cascade
);
create index on public.attendance (member_id);

-- Money records are never edited or deleted. A mistake is cancelled with a reason and entered again.
create table public.giving (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references public.branches(id),
  number      int not null,
  kind        text not null check (kind in ('tithe','offering','thanksgiving','seed','building','donation','other')),
  member_id   uuid,
  person_name text not null default '',
  amount      numeric(12,2) not null check (amount > 0),
  paid_on     date not null default current_date check (paid_on between '2000-01-01' and current_date + 1),
  for_month   date check (extract(day from for_month) = 1),
  method      text not null default 'cash' check (method in ('cash','momo','bank','cheque')),
  reference   text not null default '',
  note        text not null default '',
  recorded_by uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid, cancel_reason text,
  unique (branch_id, number),
  foreign key (branch_id, member_id) references public.members(branch_id, id),
  check (kind <> 'tithe' or (member_id is not null and for_month is not null))
);
create index on public.giving (branch_id, paid_on);
create index on public.giving (member_id);

create table public.welfare (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references public.branches(id),
  number      int not null,
  kind        text not null check (kind in ('contribution','support')),
  category    text not null default '' check (category in ('','bereavement','sickness','wedding','naming','hardship','other')),
  member_id   uuid,
  person_name text not null default '',
  amount      numeric(12,2) not null check (amount > 0),
  paid_on     date not null default current_date check (paid_on between '2000-01-01' and current_date + 1),
  for_month   date check (extract(day from for_month) = 1),
  method      text not null default 'cash' check (method in ('cash','momo','bank','cheque')),
  reference   text not null default '',
  note        text not null default '',
  recorded_by uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid, cancel_reason text,
  unique (branch_id, number),
  foreign key (branch_id, member_id) references public.members(branch_id, id),
  check (member_id is not null or trim(person_name) <> ''),
  check (kind <> 'support' or category <> '')
);
create index on public.welfare (branch_id, paid_on);
create index on public.welfare (member_id);

create table public.expenses (
  id          uuid primary key default gen_random_uuid(),
  branch_id   uuid not null references public.branches(id),
  number      int not null,
  category    text not null check (length(trim(category)) between 2 and 60),
  person_name text not null check (trim(person_name) <> ''),
  amount      numeric(12,2) not null check (amount > 0),
  paid_on     date not null default current_date check (paid_on between '2000-01-01' and current_date + 1),
  method      text not null default 'cash' check (method in ('cash','momo','bank','cheque')),
  reference   text not null default '',
  note        text not null default '',
  recorded_by uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  cancelled_at timestamptz, cancelled_by uuid, cancel_reason text,
  unique (branch_id, number)
);
create index on public.expenses (branch_id, paid_on);

create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  branch_id  uuid references public.branches(id), -- empty means every branch
  title      text not null check (length(trim(title)) between 2 and 120),
  body       text not null default '',
  event_on   date,
  event_time text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.activity_log (
  id        bigint generated always as identity primary key,
  branch_id uuid,
  at        timestamptz not null default now(),
  who       uuid,
  action    text not null,
  about     text not null
);

-- 2. WHO MAY DO WHAT ------------------------------------------------------

create function public.my_role() returns text
language sql stable security definer set search_path = public, pg_temp as
$$ select role from profiles where id = auth.uid() and status = 'approved' $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(my_role() = 'admin', false) $$;

-- The two accounts that see every branch.
create function public.is_leader() returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(my_role() in ('admin','overseer'), false) $$;

-- The one branch a Church Administrator runs. Empty for everyone else.
create function public.managed_branch() returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select branch_id from profiles where id = auth.uid() and status = 'approved' and role = 'church_admin' $$;

-- The one branch a Church Administrator or an attendance recorder belongs to. Empty for everyone else.
create function public.my_branch() returns uuid
language sql stable security definer set search_path = public, pg_temp as
$$ select branch_id from profiles where id = auth.uid() and status = 'approved' and role in ('church_admin','attendance') $$;

create function public.can_manage(b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as
$$ select is_leader() or coalesce(b = managed_branch(), false) $$;

create function public.my_access() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email, 'status', p.status,
    'role', p.role, 'branch_id', p.branch_id, 'requested_role', p.requested_role, 'requested_branch', b.name)
  from profiles p left join branches b on b.id = p.requested_branch_id where p.id = auth.uid()
$$;

-- 3. BRANCHES, SIGN-UP AND ACCOUNTS ---------------------------------------

-- Every new branch starts with the usual departments. The branch can add its own.
create function public.on_new_branch() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into departments (branch_id, name) select new.id, unnest(array['Ushering','Finance','Welfare','Administration','Choir','Media','Protocol',
    'Children''s Ministry','Youth Ministry','Prayer','Evangelism','Men''s Fellowship','Women''s Fellowship']);
  return null;
end $$;
create trigger on_new_branch after insert on public.branches for each row execute function public.on_new_branch();

-- A Church Administrator may change the address, phone and form of their branch, but not rename or close it.
create function public.guard_branch() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not is_admin() and (new.name <> old.name or new.active <> old.active) then raise exception 'Only the administrator can rename or close a branch.'; end if;
  return new;
end $$;
create trigger guard_branch before update on public.branches for each row execute function public.guard_branch();

-- Gives the next number in that branch. The app cannot choose or skip numbers.
create function public.give_number() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  insert into counters as c (branch_id, book, last) values (new.branch_id, tg_table_name, 1)
    on conflict (branch_id, book) do update set last = c.last + 1 returning last into n;
  if tg_table_name = 'members' then new.member_no := n; else new.number := n; end if;
  return new;
end $$;
create trigger give_number before insert on public.members for each row execute function public.give_number();
create trigger give_number before insert on public.giving for each row execute function public.give_number();
create trigger give_number before insert on public.welfare for each row execute function public.give_number();
create trigger give_number before insert on public.expenses for each row execute function public.give_number();

-- The sign-up page needs the names of the branches before anyone is signed in.
create function public.signup_branches() returns table (id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as
$$ select b.id, b.name from branches b where b.active order by b.name $$;

-- What a person chooses at sign-up is only a request. It gives no access until someone approves it.
create function public.on_sign_up() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); b uuid;
begin
  select id into b from branches where id::text = m->>'branch_id' and active;
  insert into profiles (id, full_name, phone, email, requested_role, requested_branch_id)
  values (new.id, coalesce(nullif(left(trim(m->>'full_name'), 120), ''), 'No name given'), left(coalesce(m->>'phone', ''), 30), coalesce(new.email, ''),
    case when m->>'role' in ('overseer','church_admin','attendance') then m->>'role' else 'attendance' end, b);
  return new;
end $$;
create trigger on_sign_up after insert on auth.users for each row execute function public.on_sign_up();

create function public.set_account(account uuid, new_status text, new_role text, new_branch uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old profiles;
begin
  if not is_leader() then raise exception 'Only the administrator or the General Overseer can change accounts.'; end if;
  if account = auth.uid() then raise exception 'You cannot change your own account.'; end if;
  select * into old from profiles where id = account for update;
  if not found then raise exception 'Account not found.'; end if;
  if not is_admin() and (old.role in ('admin','overseer') or new_role in ('admin','overseer')) then
    raise exception 'Only the administrator can give or change this kind of account.';
  end if;
  if new_status = 'approved' and new_role in ('church_admin','attendance') and new_branch is null then raise exception 'Choose the branch for this account.'; end if;
  update profiles set status = new_status, role = new_role, branch_id = case when new_role in ('church_admin','attendance') then new_branch end,
    decided_by = auth.uid(), decided_at = now() where id = account;
end $$;

create function public.update_my_details(new_name text, new_phone text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if length(trim(coalesce(new_name,''))) < 2 then raise exception 'Enter your full name.'; end if;
  update profiles set full_name = left(trim(new_name), 120), phone = left(trim(coalesce(new_phone,'')), 30) where id = auth.uid();
end $$;

-- For the SQL Editor only: turns one signed-up account into the administrator.
create function public.make_administrator(their_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update profiles set role = 'admin', status = 'approved', branch_id = null, decided_at = now() where lower(email) = lower(trim(their_email));
  if not found then raise exception 'No account has signed up with that email yet.'; end if;
  return 'Done. Sign out of the app and sign in again.';
end $$;

-- Stops an old members' form link and makes a new one.
create function public.new_form_link(b uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not can_manage(b) then raise exception 'You do not have access to this branch.'; end if;
  update branches set form_code = substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20) where id = b;
end $$;

-- 4. THE MEMBERS' FORM (no account needed) --------------------------------
-- People without an account can call only these two functions. They can send a form, and can never read one back.

create function public.open_form(form text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('branch', b.name, 'departments',
    (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active))
  from branches b where b.form_code = form and b.form_open and b.active
$$;

create function public.send_form(form text, details jsonb, photo text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; d jsonb := '{}'; k text; v text; born date; joined date;
begin
  select id into b from branches where form_code = form and form_open and active for update;
  if b is null then raise exception 'This form is closed. Ask the church office for the new link.'; end if;
  if (select count(*) from member_forms where branch_id = b) >= 600 then raise exception 'The church office has many forms waiting. Please try again later.'; end if;
  -- Keep only the known answers, each at a sensible length.
  foreach k in array array['first_name','surname','other_names','sex','birth_date','phone','whatsapp','address','marital_status','occupation','department_id','joined_on','water_baptised','holy_ghost_baptised','emergency_name','emergency_phone'] loop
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
  if d->>'department_id' <> '' and not exists (select 1 from departments where id::text = d->>'department_id' and branch_id = b) then d := d || '{"department_id":""}'; end if;
  if photo is not null and (photo not like 'data:image/jpeg;base64,%' or length(photo) >= 70000) then raise exception 'That photo cannot be used. Try another one.'; end if;
  -- The same person sending again replaces their first form while it is still waiting.
  delete from member_forms f where f.branch_id = b and f.details->>'phone' = d->>'phone'
    and lower(f.details->>'surname') = lower(d->>'surname') and lower(f.details->>'first_name') = lower(d->>'first_name');
  insert into member_forms (branch_id, details, photo) values (b, d, photo);
end $$;

-- Adds the person as a new member, or fills in a member who is already in the list.
create function public.accept_form(form uuid, existing uuid default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare f member_forms; d jsonb; m uuid; dep uuid;
begin
  select * into f from member_forms where id = form for update;
  if not found then raise exception 'This form has already been dealt with.'; end if;
  if not can_manage(f.branch_id) then raise exception 'You do not have access to this branch.'; end if;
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

-- 5. LISTS AND TOTALS -----------------------------------------------------
-- "b" is the branch to show. Leaders may leave it empty for every branch. Everyone else gets only their own, whatever they ask for.

create function public.people(b uuid default null) returns table (id uuid, branch_id uuid, member_no int, name text, sex text, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.branch_id, m.member_no, trim(m.surname || ' ' || m.first_name || ' ' || m.other_names), m.sex, m.status from members m
  where ((select is_leader()) or m.branch_id = (select my_branch())) and (b is null or m.branch_id = b) order by 4, 1
$$;

create function public.staff_names() returns table (id uuid, full_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.full_name from profiles p where p.status <> 'pending' and (is_leader() or (my_role() is not null and (p.role in ('admin','overseer') or p.branch_id = my_branch())))
$$;

create function public.service_list(b uuid default null, how_many int default 60) returns table
  (id uuid, branch_id uuid, service_date date, kind text, title text, visitors_men int, visitors_women int, visitors_children int, men bigint, women bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.id, s.branch_id, s.service_date, s.kind, s.title, s.visitors_men, s.visitors_women, s.visitors_children,
    count(m.id) filter (where m.sex = 'male'), count(m.id) filter (where m.sex = 'female')
  from services s left join attendance a on a.service_id = s.id left join members m on m.id = a.member_id
  where ((select is_leader()) or s.branch_id = (select my_branch())) and (b is null or s.branch_id = b)
  group by s.id order by s.service_date desc, s.created_at desc limit least(how_many, 500)
$$;

-- Active members who missed every one of their branch's last few Sunday services.
create function public.absent_members(b uuid default null, last_sundays int default 3) returns table
  (id uuid, branch_id uuid, member_no int, name text, phone text, last_seen date)
language sql stable security definer set search_path = public, pg_temp as $$
  with ranked as (select s.id, s.branch_id, s.service_date, row_number() over (partition by s.branch_id order by s.service_date desc) as place
      from services s where s.kind = 'sunday' and exists (select 1 from attendance a where a.service_id = s.id)),
    recent as (select * from ranked where place <= greatest(last_sundays, 1))
  select m.id, m.branch_id, m.member_no, trim(m.surname || ' ' || m.first_name || ' ' || m.other_names),
    case when can_manage(m.branch_id) then m.phone else '' end,
    (select max(s.service_date) from attendance a join services s on s.id = a.service_id where a.member_id = m.id)
  from members m
  where ((select is_leader()) or m.branch_id = (select my_branch())) and (b is null or m.branch_id = b) and m.status = 'active'
    and (select count(*) from recent r where r.branch_id = m.branch_id) >= last_sundays
    and m.created_at::date <= (select min(r.service_date) from recent r where r.branch_id = m.branch_id)
    and not exists (select 1 from attendance a join recent r on r.id = a.service_id where a.member_id = m.id)
  order by 6 nulls first, 4
$$;

-- One row per member with 12 monthly totals. source is 'tithe' or 'welfare'.
create function public.year_grid(source text, y int, b uuid default null) returns table (id uuid, branch_id uuid, member_no int, name text, months numeric[], total numeric)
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
  where ((select is_leader()) or m.branch_id = (select managed_branch())) and (b is null or m.branch_id = b) and (m.status = 'active' or s.total > 0)
  order by 4, 1
$$;

create function public.welfare_balance(b uuid default null) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select case when my_role() in ('admin','overseer','church_admin') then
    coalesce((select sum(case kind when 'contribution' then amount else -amount end) from welfare w
      where cancelled_at is null and (is_leader() or w.branch_id = managed_branch()) and (b is null or w.branch_id = b)), 0) end
$$;

create function public.finance_summary(from_date date, to_date date, b uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare one uuid := case when is_leader() then b else managed_branch() end;
begin
  if not is_leader() and (one is null or b is distinct from one and b is not null) then raise exception 'You do not have access to these financial reports.'; end if;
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

-- Only includes the figures this person is allowed to see.
create function public.dashboard(b uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare boss boolean := is_leader(); one uuid; out jsonb;
begin
  if my_role() is null then return null; end if;
  one := case when boss then b else my_branch() end;
  out := jsonb_build_object('services', case when one is not null then (select coalesce(jsonb_agg(s order by s.service_date), '[]') from service_list(one, 8) s) end);
  if can_manage(one) then
    out := out || jsonb_build_object(
      'members', (select count(*) from members m where m.status = 'active' and (one is null or m.branch_id = one)),
      'new_members', (select count(*) from members m where m.status in ('active','visitor') and m.joined_on >= date_trunc('month', current_date) and (one is null or m.branch_id = one)),
      'forms', (select count(*) from member_forms f where one is null or f.branch_id = one),
      'birthdays', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', trim(m.first_name || ' ' || m.surname), 'phone', m.phone, 'day', g::date, 'branch_id', m.branch_id) order by g), '[]')
        from generate_series(current_date, current_date + 6, interval '1 day') g join members m on m.status = 'active' and to_char(m.birth_date, 'MMDD') = to_char(g, 'MMDD') where one is null or m.branch_id = one),
      'giving_month', (select coalesce(sum(amount), 0) from giving x where cancelled_at is null and paid_on >= date_trunc('month', current_date) and (one is null or x.branch_id = one)),
      'expenses_month', (select coalesce(sum(amount), 0) from expenses x where cancelled_at is null and paid_on >= date_trunc('month', current_date) and (one is null or x.branch_id = one)),
      'welfare_balance', welfare_balance(one));
  end if;
  if boss then
    out := out || jsonb_build_object('pending', (select count(*) from profiles where status = 'pending'));
    if one is null then
      out := out || jsonb_build_object('branches', (select coalesce(jsonb_agg(x order by x.name), '[]') from (select br.id, br.name, br.active,
        (select count(*) from members m where m.branch_id = br.id and m.status = 'active') members,
        (select s.service_date from services s where s.branch_id = br.id order by s.service_date desc, s.created_at desc limit 1) last_date,
        (select s.men + s.women + s.visitors_men + s.visitors_women + s.visitors_children from service_list(br.id, 1) s) last_total,
        (select coalesce(sum(amount), 0) from giving g where g.branch_id = br.id and cancelled_at is null and paid_on >= date_trunc('month', current_date)) giving_month,
        (select coalesce(sum(amount), 0) from expenses e where e.branch_id = br.id and cancelled_at is null and paid_on >= date_trunc('month', current_date)) expenses_month,
        welfare_balance(br.id) welfare from branches br) x));
    end if;
  end if;
  return jsonb_strip_nulls(out);
end $$;

create function public.cancel_entry(book text, entry uuid, reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid;
begin
  if length(trim(coalesce(reason, ''))) < 3 then raise exception 'Write the reason for cancelling.'; end if;
  if book not in ('giving','welfare','expenses') then raise exception 'Unknown record.'; end if;
  execute format('select branch_id from %I where id = $1', book) into b using entry;
  if b is null or not can_manage(b) then raise exception 'You do not have access to cancel this.'; end if;
  execute format('update %I set cancelled_at = now(), cancelled_by = $2, cancel_reason = $3 where id = $1 and cancelled_at is null returning branch_id', book) into b using entry, auth.uid(), trim(reason);
  if b is null then raise exception 'This entry was already cancelled.'; end if;
end $$;

-- 6. ACTIVITY LOG ---------------------------------------------------------

create function public.log_activity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb := to_jsonb(coalesce(new, old)); o jsonb := to_jsonb(old); what text; act text; who_for text; b uuid := (r->>'branch_id')::uuid;
begin
  if tg_table_name in ('giving','welfare','expenses') then
    who_for := coalesce((select surname || ' ' || first_name from members where id = (r->>'member_id')::uuid), nullif(r->>'person_name',''), 'no name');
    act := case when tg_op = 'INSERT' then 'recorded' else 'cancelled' end;
    what := tg_table_name || ' no. ' || (r->>'number') || ', ' || coalesce(r->>'kind', r->>'category') || ', GHS ' || (r->>'amount') || ', ' || who_for
      || case when tg_op = 'UPDATE' then '. Reason: ' || coalesce(r->>'cancel_reason','') else '' end;
  elsif tg_table_name = 'profiles' then
    if o->>'status' is not distinct from r->>'status' and o->>'role' is not distinct from r->>'role' and o->>'branch_id' is not distinct from r->>'branch_id' then return null; end if;
    act := 'changed account'; what := (r->>'full_name') || ': ' || (r->>'status') || ', ' || replace(r->>'role', '_', ' ') || coalesce(', ' || (select name from branches where id = b), '');
  elsif tg_table_name = 'members' then
    act := case tg_op when 'INSERT' then 'added member' when 'DELETE' then 'deleted member' else 'changed member' end; what := (r->>'surname') || ' ' || (r->>'first_name');
  elsif tg_table_name = 'branches' then
    b := (r->>'id')::uuid; act := case when tg_op = 'INSERT' then 'created branch' else 'changed branch' end; what := r->>'name';
  else act := 'deleted service'; what := (r->>'kind') || ' service of ' || (r->>'service_date'); end if;
  insert into activity_log (branch_id, who, action, about) values (b, auth.uid(), act, what);
  return null;
end $$;
create trigger log after insert or update on public.giving for each row execute function public.log_activity();
create trigger log after insert or update on public.welfare for each row execute function public.log_activity();
create trigger log after insert or update on public.expenses for each row execute function public.log_activity();
create trigger log after update on public.profiles for each row execute function public.log_activity();
create trigger log after insert or update or delete on public.members for each row execute function public.log_activity();
create trigger log after insert or update on public.branches for each row execute function public.log_activity();
create trigger log after delete on public.services for each row execute function public.log_activity();

-- 7. LOCKS (row level security) ------------------------------------------

alter table public.branches enable row level security;
alter table public.counters enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.members enable row level security;
alter table public.member_photos enable row level security;
alter table public.member_forms enable row level security;
alter table public.services enable row level security;
alter table public.attendance enable row level security;
alter table public.giving enable row level security;
alter table public.welfare enable row level security;
alter table public.expenses enable row level security;
alter table public.posts enable row level security;
alter table public.activity_log enable row level security;

revoke all on public.branches, public.counters, public.departments, public.profiles, public.members, public.member_photos, public.member_forms, public.services, public.attendance, public.giving, public.welfare, public.expenses, public.posts, public.activity_log from anon, authenticated;

-- Branches: only the administrator creates one. A Church Administrator may change the address and phone of their own.
grant select on public.branches to authenticated;
grant insert (name, code, address, phone), update (name, address, phone, active, form_open) on public.branches to authenticated;
create policy "read" on public.branches for select to authenticated using ((select is_leader()) or id = (select my_branch()));
create policy "create" on public.branches for insert to authenticated with check ((select is_admin()));
create policy "change" on public.branches for update to authenticated using ((select is_admin()) or id = (select managed_branch())) with check ((select is_admin()) or id = (select managed_branch()));

grant select on public.departments to authenticated;
grant insert (branch_id, name), update (name, active) on public.departments to authenticated;
create policy "read" on public.departments for select to authenticated using ((select is_leader()) or branch_id = (select my_branch()));
create policy "add" on public.departments for insert to authenticated with check ((select is_leader()) or branch_id = (select managed_branch()));
create policy "change" on public.departments for update to authenticated using ((select is_leader()) or branch_id = (select managed_branch())) with check ((select is_leader()) or branch_id = (select managed_branch()));

grant select on public.profiles to authenticated;
create policy "read" on public.profiles for select to authenticated using (id = (select auth.uid()) or (select is_leader()));

grant select, delete on public.members to authenticated;
grant insert (branch_id, first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_id, joined_on, water_baptised, holy_ghost_baptised, status, emergency_name, emergency_phone, notes),
      update (first_name, surname, other_names, sex, birth_date, phone, whatsapp, address, marital_status, occupation, department_id, joined_on, water_baptised, holy_ghost_baptised, status, emergency_name, emergency_phone, notes) on public.members to authenticated;
create policy "read" on public.members for select to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));
create policy "add" on public.members for insert to authenticated with check ((select is_leader()) or branch_id = (select managed_branch()));
create policy "change" on public.members for update to authenticated using ((select is_leader()) or branch_id = (select managed_branch())) with check ((select is_leader()) or branch_id = (select managed_branch()));
create policy "delete" on public.members for delete to authenticated using ((select is_admin()));

-- The inner question only finds members this person may see, so photos follow the same rule.
grant select, insert, update, delete on public.member_photos to authenticated;
create policy "all" on public.member_photos for all to authenticated using (exists (select 1 from public.members m where m.id = member_id)) with check (exists (select 1 from public.members m where m.id = member_id));

grant select, delete on public.member_forms to authenticated;
create policy "read" on public.member_forms for select to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));
create policy "refuse" on public.member_forms for delete to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));

grant select, delete on public.services to authenticated;
grant insert (branch_id, service_date, kind, title, visitors_men, visitors_women, visitors_children), update (visitors_men, visitors_women, visitors_children) on public.services to authenticated;
create policy "read" on public.services for select to authenticated using ((select is_leader()) or branch_id = (select my_branch()));
create policy "add" on public.services for insert to authenticated with check ((select is_leader()) or branch_id = (select my_branch()));
create policy "change" on public.services for update to authenticated using ((select is_leader()) or branch_id = (select my_branch())) with check ((select is_leader()) or branch_id = (select my_branch()));
-- A service opened by mistake may be deleted by the branch, but only while nobody is marked in it.
create policy "delete" on public.services for delete to authenticated using ((select is_admin()) or (((select is_leader()) or branch_id = (select my_branch())) and not exists (select 1 from public.attendance a where a.service_id = services.id)));

grant select, delete on public.attendance to authenticated;
grant insert (branch_id, service_id, member_id) on public.attendance to authenticated;
create policy "read" on public.attendance for select to authenticated using ((select is_leader()) or branch_id = (select my_branch()));
create policy "mark" on public.attendance for insert to authenticated with check ((select is_leader()) or branch_id = (select my_branch()));
create policy "unmark" on public.attendance for delete to authenticated using ((select is_leader()) or branch_id = (select my_branch()));

-- Money: add and read only. There is no permission to edit or delete, for anyone.
grant select on public.giving, public.welfare, public.expenses to authenticated;
grant insert (branch_id, kind, member_id, person_name, amount, paid_on, for_month, method, reference, note) on public.giving to authenticated;
grant insert (branch_id, kind, category, member_id, person_name, amount, paid_on, for_month, method, reference, note) on public.welfare to authenticated;
grant insert (branch_id, category, person_name, amount, paid_on, method, reference, note) on public.expenses to authenticated;
create policy "read" on public.giving for select to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));
create policy "add" on public.giving for insert to authenticated with check ((select is_leader()) or branch_id = (select managed_branch()));
create policy "read" on public.welfare for select to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));
create policy "add" on public.welfare for insert to authenticated with check ((select is_leader()) or branch_id = (select managed_branch()));
create policy "read" on public.expenses for select to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));
create policy "add" on public.expenses for insert to authenticated with check ((select is_leader()) or branch_id = (select managed_branch()));

-- Announcements: a branch sees its own and those for every branch.
grant select, delete on public.posts to authenticated;
grant insert (branch_id, title, body, event_on, event_time) on public.posts to authenticated;
create policy "read" on public.posts for select to authenticated using ((select is_leader()) or branch_id = (select my_branch()) or (branch_id is null and (select my_role()) is not null));
create policy "add" on public.posts for insert to authenticated with check ((select is_leader()) or branch_id = (select managed_branch()));
create policy "delete" on public.posts for delete to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));

grant select on public.activity_log to authenticated;
create policy "read" on public.activity_log for select to authenticated using ((select is_leader()) or branch_id = (select managed_branch()));

-- Functions: nobody by default, then only signed-in people, and only the ones the app calls.
revoke all on function public.my_role(), public.is_admin(), public.is_leader(), public.managed_branch(), public.my_branch(), public.can_manage(uuid), public.my_access(), public.on_new_branch(), public.guard_branch(), public.give_number(), public.signup_branches(), public.on_sign_up(), public.set_account(uuid,text,text,uuid), public.update_my_details(text,text), public.make_administrator(text), public.new_form_link(uuid), public.open_form(text), public.send_form(text,jsonb,text), public.accept_form(uuid,uuid), public.people(uuid), public.staff_names(), public.service_list(uuid,int), public.absent_members(uuid,int), public.year_grid(text,int,uuid), public.welfare_balance(uuid), public.finance_summary(date,date,uuid), public.dashboard(uuid), public.cancel_entry(text,uuid,text), public.log_activity() from public, anon, authenticated;
grant execute on function public.my_role(), public.is_admin(), public.is_leader(), public.managed_branch(), public.my_branch(), public.can_manage(uuid), public.my_access(), public.signup_branches(), public.set_account(uuid,text,text,uuid), public.update_my_details(text,text), public.new_form_link(uuid), public.open_form(text), public.send_form(text,jsonb,text), public.accept_form(uuid,uuid), public.people(uuid), public.staff_names(), public.service_list(uuid,int), public.absent_members(uuid,int), public.year_grid(text,int,uuid), public.welfare_balance(uuid), public.finance_summary(date,date,uuid), public.dashboard(uuid), public.cancel_entry(text,uuid,text) to authenticated;
-- The only three things a person without an account can do: see branch names at sign-up, open the members' form, and send it.
grant execute on function public.signup_branches(), public.open_form(text), public.send_form(text,jsonb,text) to anon;

-- 8. STARTING VALUES ------------------------------------------------------

-- Your first branch. You can change its name in the app, and create the others there.
insert into public.branches (name, code) values ('Headquarters', 'HQ');
delete from public.activity_log;

commit;
