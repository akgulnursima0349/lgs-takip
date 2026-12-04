-- LGS Aile Platformu · yetki yardımcıları ve RLS
-- İlke: istemci tablolara YALNIZCA okuma için erişir (RLS ile). Bütün yazmalar, kuralları denetleyen
-- app.* fonksiyonlarından (security definer) geçer. Hesap işlemleri Edge Function'da (service_role).

create or replace function app.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function app.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active);
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active and is_admin);
$$;

create or replace function app.require_role(variadic p_roles text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.my_role() is null or not (app.my_role() = any (p_roles)) then
    raise exception 'Bu işlem için yetkiniz yok.' using errcode = '42501';
  end if;
end;
$$;

create or replace function app.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then
    raise exception 'Bu işlem yalnızca yönetici veli tarafından yapılabilir.' using errcode = '42501';
  end if;
end;
$$;

revoke all on all functions in schema app from public;
grant execute on function app.today(), app.my_role(), app.is_active_user(), app.is_admin() to authenticated;

-- ── Tablo izinleri: anon hiçbir şey göremez; authenticated yalnızca okur ──
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;

alter table public.profiles               enable row level security;
alter table public.subjects               enable row level security;
alter table public.teacher_subjects       enable row level security;
alter table public.settings               enable row level security;
alter table public.study_capacity         enable row level security;
alter table public.target_schools         enable row level security;
alter table public.exams                  enable row level security;
alter table public.exam_subject_results   enable row level security;
alter table public.exam_outcomes          enable row level security;
alter table public.assignments            enable row level security;
alter table public.assignment_tasks       enable row level security;
alter table public.coordination_requests  enable row level security;
alter table public.kudos                  enable row level security;
alter table public.weekly_reflections     enable row level security;
alter table public.quotes                 enable row level security;

create policy read_active on public.profiles              for select to authenticated using (app.is_active_user());
create policy read_active on public.subjects              for select to authenticated using (app.is_active_user());
create policy read_active on public.teacher_subjects      for select to authenticated using (app.is_active_user());
create policy read_active on public.settings              for select to authenticated using (app.is_active_user());
create policy read_active on public.study_capacity        for select to authenticated using (app.is_active_user());
create policy read_active on public.target_schools        for select to authenticated using (app.is_active_user());
create policy read_active on public.exams                 for select to authenticated using (app.is_active_user());
create policy read_active on public.exam_subject_results  for select to authenticated using (app.is_active_user());
create policy read_active on public.exam_outcomes         for select to authenticated using (app.is_active_user());
create policy read_active on public.assignments           for select to authenticated using (app.is_active_user());
create policy read_active on public.assignment_tasks      for select to authenticated using (app.is_active_user());
create policy read_active on public.coordination_requests for select to authenticated using (app.is_active_user());
create policy read_active on public.kudos                 for select to authenticated using (app.is_active_user());
create policy read_active on public.quotes                for select to authenticated using (app.is_active_user());
-- Haftalık yansıtma öğrencinindir; veliler yalnızca paylaşılanları görür, öğretmenler görmez
create policy read_reflections on public.weekly_reflections for select to authenticated using (
  app.my_role() = 'student' or (app.my_role() = 'parent' and shared_with_parents)
);
