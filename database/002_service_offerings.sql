-- Offerings recorded against the service they were taken in.
-- Run once, after 001_setup.sql: Supabase > SQL Editor > New query > paste all of this > Run.
-- It only adds a column. It changes and deletes nothing that is already saved.
-- Who may see or record an offering stays as it was: the Administrator, the General Overseer,
-- and the Church Administrator of that branch. Attendance recorders cannot.

begin;

alter table public.giving add column service_id uuid;

-- The service must belong to the same branch as the money. A service with an offering cannot be deleted.
alter table public.giving add constraint giving_service_same_branch
  foreign key (branch_id, service_id) references public.services (branch_id, id);
create index giving_service_id on public.giving (service_id) where service_id is not null;

grant insert (service_id) on public.giving to authenticated;

commit;

notify pgrst, 'reload schema';
