-- Multi-lab onboarding: labs can sign up themselves or be created by a Calitra
-- operator, and an operator can disable a lab (its members are then locked out,
-- exactly like deactivated users; nothing is deleted).
alter table public.labs
  add column is_active boolean not null default true,
  add column created_via text not null default 'operator' check (created_via in ('signup', 'operator'));

-- Access helpers also require the lab to be active.
create or replace function public.my_lab() returns uuid
language sql stable security definer set search_path = public as $$
  select u.lab_id from public.users u join public.labs l on l.id = u.lab_id
  where u.id = auth.uid() and u.is_active and l.is_active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select u.role = 'admin' from public.users u join public.labs l on l.id = u.lab_id
    where u.id = auth.uid() and u.is_active and l.is_active
  ), false)
$$;
