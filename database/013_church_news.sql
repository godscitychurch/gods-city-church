-- Church news for members without accounts: announcements, newsletters and blogs, on their own page of the app, with comments.
-- Run once, after 012: Supabase > SQL Editor > New query > paste all of this > Run.
-- The announcements you have now stay for accounts only. Nothing is put on the members' page until you choose it. Nothing is deleted.
-- The General Overseer and the Church Administrator can write posts from now on. You can change that under "What accounts can do".

begin;

alter table public.posts
  add column kind        text not null default 'announcement' check (kind in ('announcement','newsletter','blog')),
  add column for_members boolean not null default false, -- true: anyone with the link can read it, without an account
  add column author      text not null default '' check (length(author) <= 80),
  add column link        text not null default '' check (link = '' or (link ~* '^https://[^\s]+$' and length(link) <= 500)),
  add column comments_open boolean not null default true,
  add column changed_at  timestamptz,
  add constraint posts_length check (length(body) <= 30000) not valid;
create index on public.posts (created_at desc) where for_members;

-- The same accounts that can post and remove can now also change a post. A post stays in the branch it was written for.
grant insert (kind, for_members, author, link, comments_open) on public.posts to authenticated;
grant update (title, body, event_on, event_time, kind, for_members, author, link, comments_open) on public.posts to authenticated;
create policy "change" on public.posts for update to authenticated
  using ((select may_all('{posts}', 2)) or branch_id = (select may_branch('{posts}', 2)))
  with check ((select may_all('{posts}', 2)) or branch_id = (select may_branch('{posts}', 2)));

create function public.post_changed() returns trigger
language plpgsql set search_path = public, pg_temp as $$ begin new.changed_at := now(); return new; end $$;
create trigger post_changed before update on public.posts for each row execute function public.post_changed();
revoke all on function public.post_changed() from public, anon, authenticated;

-- Who writes, from the start. Only for the kinds the church named; every other choice stays as it is.
update public.role_access set level = 2, usual = 2 where area = 'posts' and role in ('overseer','church_admin');

-- COMMENTS. Members write only a name and a comment. A comment waits until someone who may write posts for that branch has checked it.
create table public.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  name       text not null check (length(name) between 2 and 60),
  body       text not null check (length(body) between 1 and 1000),
  shown      boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.post_comments (post_id, created_at);
create index on public.post_comments (created_at) where not shown;
alter table public.post_comments enable row level security;
revoke all on public.post_comments from public, anon, authenticated;
grant select, delete on public.post_comments to authenticated;
grant update (shown) on public.post_comments to authenticated;
create policy "check" on public.post_comments for all to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and ((select may_all('{posts}', 2)) or p.branch_id = (select may_branch('{posts}', 2)))))
  with check (exists (select 1 from public.posts p where p.id = post_id and ((select may_all('{posts}', 2)) or p.branch_id = (select may_branch('{posts}', 2)))));

-- One switch for the whole church: check comments first, or show them at once.
create table public.news_settings (only_one boolean primary key default true check (only_one), check_comments boolean not null default true);
insert into public.news_settings default values;
alter table public.news_settings enable row level security;
revoke all on public.news_settings from public, anon, authenticated;
create function public.comments_checked() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$ select check_comments from news_settings $$;
create function public.set_comments_checked(yes boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not is_admin() then raise exception 'Only the administrator can change this.'; end if;
  update news_settings set check_comments = coalesce(yes, true) where only_one;
  insert into activity_log (who, action, about) values (auth.uid(), 'changed church news', case when coalesce(yes, true) then 'comments are checked first' else 'comments show at once' end);
end $$;

-- For people without an account. Says whether the comment shows at once.
create function public.add_comment(post uuid, my_name text, comment text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n text := regexp_replace(trim(coalesce(my_name, '')), '\s+', ' ', 'g'); c text := trim(coalesce(comment, '')); now_shown boolean := not comments_checked();
begin
  if not exists (select 1 from posts p left join branches b on b.id = p.branch_id where p.id = post and p.for_members and p.comments_open and (p.branch_id is null or b.active)) then raise exception 'This post does not take comments.'; end if;
  if length(n) not between 2 and 60 then raise exception 'Write your name.'; end if;
  if length(c) not between 1 and 1000 then raise exception 'Write a comment of up to 1,000 letters.'; end if;
  -- Stops a flood of comments from filling the database.
  if (select count(*) from post_comments where created_at > now() - interval '1 minute') >= 30 or (select count(*) from post_comments where post_id = post) >= 1000
    or (select count(*) from post_comments where not shown) >= 500 then raise exception 'Many comments are waiting. Please try again later.'; end if;
  insert into post_comments (post_id, name, body, shown) values (post, n, c, now_shown);
  return now_shown;
end $$;
revoke all on function public.comments_checked(), public.set_comments_checked(boolean), public.add_comment(uuid, text, text) from public, anon, authenticated;
grant execute on function public.comments_checked(), public.set_comments_checked(boolean) to authenticated;
grant execute on function public.add_comment(uuid, text, text) to anon, authenticated;

-- What people without an account can read. They give only posts marked for members and checked comments, and never which account wrote a post.
-- The list has the start of each post. Closed branches are left out.
create function public.church_news() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]') from (
    select p.id, p.kind, p.title, left(p.body, 240) as start, length(p.body) > 240 as more, p.author, p.link <> '' as has_link, p.event_on, p.event_time, p.created_at, b.name as branch,
      (select count(*) from post_comments c where c.post_id = p.id and c.shown) as comments
    from posts p left join branches b on b.id = p.branch_id
    where p.for_members and (p.branch_id is null or b.active) order by p.created_at desc, p.id limit 200) x
$$;
create function public.church_post(post uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', p.id, 'kind', p.kind, 'title', p.title, 'body', p.body, 'author', p.author, 'link', p.link, 'event_on', p.event_on, 'event_time', p.event_time, 'created_at', p.created_at, 'branch', b.name, 'comments_open', p.comments_open,
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'body', c.body, 'created_at', c.created_at) order by c.created_at, c.id), '[]') from post_comments c where c.post_id = p.id and c.shown))
  from posts p left join branches b on b.id = p.branch_id where p.id = post and p.for_members and (p.branch_id is null or b.active)
$$;
revoke all on function public.church_news(), public.church_post(uuid) from public, anon, authenticated;
grant execute on function public.church_news(), public.church_post(uuid) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
