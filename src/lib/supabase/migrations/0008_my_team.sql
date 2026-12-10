-- =====================================================================
-- ShiftPilot · "My team" for employees
-- =====================================================================
-- Employees can't read other people's rows (RLS from Step 2), because those rows
-- hold HR details (email, phone, hours, holiday days). This function returns only
-- what a colleague may see: name, job title, role, and whether they're off today.

create or replace function public.my_team_members()
returns table (id uuid, full_name text, job_title text, role public.app_role, team_name text, is_me boolean, off_today boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me    public.employees;
  today date;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  today := private.company_today(me.company_id);

  return query
  select e.id, e.full_name, e.job_title, e.role, t.name,
         e.id = me.id,
         exists (select 1 from public.leave_requests r
                 where r.employee_id = e.id and r.status = 'approved'
                   and r.start_date <= today and r.end_date >= today)
  from public.employees e
  left join public.teams t on t.id = e.team_id
  where e.company_id = me.company_id
    and e.status = 'active'
    and (e.id = me.id or (me.team_id is not null and e.team_id = me.team_id))
  order by (e.role = 'manager') desc, e.full_name;   -- the manager first
end;
$$;

revoke execute on function public.my_team_members() from public, anon;
grant  execute on function public.my_team_members() to authenticated;