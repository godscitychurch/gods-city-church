-- One form link for the whole church. Members choose their own branch on the form.
-- Run once, after 008: Supabase > SQL Editor > New query > paste all of this > Run.
-- Links and printed codes of single branches still work. They open the same form with that branch already chosen.
-- Nothing members have sent is changed or deleted.

begin;

-- The secret part of the link. The table has one row, and nobody can read it directly.
create table public.church_form (
  only_one boolean primary key default true check (only_one),
  code     text not null default substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20)
);
insert into public.church_form default values;
alter table public.church_form enable row level security;
revoke all on public.church_form from public, anon, authenticated;

-- The link, for accounts that deal with members' forms.
create function public.form_link() returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not may_all('{forms}', 2) and may_branch('{forms}', 2) is null then raise exception 'Your account does not have access to do this.'; end if;
  return (select code from church_form);
end $$;

-- A new link stops every old one, so only the Administrator can make it.
drop function public.new_form_link(uuid);
create function public.new_form_link() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then raise exception 'Only the administrator can make a new link.'; end if;
  update church_form set code = substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20) where only_one;
  update branches set form_code = substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 20) where true;
end $$;
revoke all on function public.form_link(), public.new_form_link() from public, anon, authenticated;
grant execute on function public.form_link(), public.new_form_link() to authenticated;

-- The form now gets every branch that takes forms, each with its own lists. "chosen" is the branch of an old link.
-- The last part is only for pages opened before this change.
create or replace function public.open_form(form text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('branches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name,
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'department'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'group'),
    'offices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'office')) order by b.name) from branches b where b.form_open and b.active), '[]'))
    || coalesce((select jsonb_build_object('chosen', b.id, 'branch', b.name,
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'department'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'group'),
    'offices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name), '[]') from departments d where d.branch_id = b.id and d.active and d.kind = 'office')) from branches b where b.form_code = form and b.form_open and b.active), '{}')
  where exists (select 1 from church_form where code = form) or exists (select 1 from branches where form_code = form)
$$;

create or replace function public.send_form(form text, details jsonb, photo text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b uuid; d jsonb := '{}'; k text; v text; born date; joined date; ids jsonb; grps jsonb;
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
  insert into member_forms (branch_id, details, photo) values (b, d, photo);
end $$;

commit;

notify pgrst, 'reload schema';
