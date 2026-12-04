-- LGS Aile Platformu · iş kuralları ve yazma fonksiyonları
-- Her fonksiyon security definer'dır ve ilk iş olarak çağıranın rolünü denetler.

-- ── Tetikleyiciler ─────────────────────────────────────────────────────

-- Görev dinlenme gününe ve ödevin teslim tarihinden sonraya planlanamaz (pedagojik ilke P4)
create or replace function app.trg_task_rules() returns trigger
language plpgsql set search_path = '' as $$
declare v_due date;
begin
  if tg_op = 'UPDATE' and new.planned_date = old.planned_date then
    return new;
  end if;
  if exists (select 1 from public.study_capacity c
             where c.weekday = extract(isodow from new.planned_date) and c.is_rest_day) then
    raise exception 'Dinlenme gününe görev planlanamaz (%).', to_char(new.planned_date, 'DD.MM.YYYY')
      using errcode = 'check_violation';
  end if;
  select due_date into v_due from public.assignments where id = new.assignment_id;
  if new.planned_date > v_due then
    raise exception 'Görev teslim tarihinden sonraya planlanamaz.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger assignment_tasks_rules before insert or update on public.assignment_tasks
  for each row execute function app.trg_task_rules();

create or replace function app.trg_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger assignments_touch before update on public.assignments for each row execute function app.trg_touch();
create trigger settings_touch before update on public.settings for each row execute function app.trg_touch();
create trigger reflections_touch before update on public.weekly_reflections for each row execute function app.trg_touch();

-- ── Hesap ──────────────────────────────────────────────────────────────

create or replace function public.mark_password_changed() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active_user() then raise exception 'Oturum geçersiz.' using errcode = '42501'; end if;
  update public.profiles set must_change_password = false where id = auth.uid();
end;
$$;

create or replace function public.ack_privacy() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active_user() then raise exception 'Oturum geçersiz.' using errcode = '42501'; end if;
  update public.profiles set privacy_ack_at = coalesce(privacy_ack_at, now()) where id = auth.uid();
end;
$$;

-- ── Ayarlar ────────────────────────────────────────────────────────────

-- Öğrencinin kendi görünüm tercihleri (özerklik, P7)
create or replace function public.update_student_prefs(p_show_countdown boolean, p_show_quote boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  update public.settings set show_countdown = p_show_countdown, show_quote = p_show_quote where id;
end;
$$;

create or replace function public.update_settings(
  p_exam_date date, p_school_year_start date, p_show_rankings_to_student boolean, p_capacity_mode text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_school_year_start >= p_exam_date then
    raise exception 'Eğitim yılı başlangıcı sınav tarihinden önce olmalı.' using errcode = 'check_violation';
  end if;
  update public.settings
     set exam_date = p_exam_date, school_year_start = p_school_year_start,
         show_rankings_to_student = p_show_rankings_to_student, capacity_mode = p_capacity_mode
   where id;
end;
$$;

-- p_rows: [{"weekday":1,"minutes":90,"is_rest_day":false}, ...] — 7 gün birden
create or replace function public.save_capacity(p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_rest int := 0; v_count int := 0;
begin
  perform app.require_admin();
  for r in select * from jsonb_array_elements(p_rows) loop
    v_count := v_count + 1;
    if (r->>'is_rest_day')::boolean then v_rest := v_rest + 1; end if;
  end loop;
  if v_count <> 7 then
    raise exception 'Haftanın yedi günü birlikte kaydedilmeli.' using errcode = 'check_violation';
  end if;
  if v_rest < 1 then
    raise exception 'Haftada en az bir dinlenme günü olmalı.' using errcode = 'check_violation';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    -- Yeni dinlenme gününde planlanmış, yapılmamış görev varsa önce yeniden planlanmalı
    if (r->>'is_rest_day')::boolean and exists (
      select 1 from public.assignment_tasks t
       where t.status <> 'done' and t.planned_date >= app.today()
         and extract(isodow from t.planned_date) = (r->>'weekday')::int
    ) then
      raise exception 'Dinlenme günü yapmak istediğiniz günde planlanmış görevler var; önce öğretmenlerin bu görevleri taşıması gerekir.'
        using errcode = 'check_violation';
    end if;
    update public.study_capacity
       set minutes = case when (r->>'is_rest_day')::boolean then 0 else (r->>'minutes')::int end,
           is_rest_day = (r->>'is_rest_day')::boolean
     where weekday = (r->>'weekday')::int;
  end loop;
end;
$$;

-- ── Hedef liseler (öğrencinin kendisi yazar, P7) ───────────────────────

create or replace function public.save_target_school(
  p_id uuid, p_name text, p_is_primary boolean, p_base_score numeric, p_percentile numeric, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_count int;
begin
  perform app.require_role('student');
  if p_id is null then
    select count(*) into v_count from public.target_schools;
    if v_count >= 3 then
      raise exception 'En fazla üç hedef lise yazılabilir: bir ana hedef ve iki yakın hedef.' using errcode = 'check_violation';
    end if;
  end if;
  if p_is_primary then
    update public.target_schools set is_primary = false where is_primary and id is distinct from p_id;
  end if;
  if p_id is null then
    insert into public.target_schools (name, is_primary, last_year_base_score, last_year_percentile, note, sort)
    values (trim(p_name), p_is_primary, p_base_score, p_percentile, nullif(trim(p_note), ''),
            coalesce((select max(sort) + 1 from public.target_schools), 0))
    returning id into v_id;
  else
    update public.target_schools
       set name = trim(p_name), is_primary = p_is_primary, last_year_base_score = p_base_score,
           last_year_percentile = p_percentile, note = nullif(trim(p_note), '')
     where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Hedef bulunamadı.' using errcode = 'no_data_found'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_target_school(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  delete from public.target_schools where id = p_id;
end;
$$;

-- ── Denemeler ──────────────────────────────────────────────────────────

-- p: {title, publisher, exam_date, pdf_path, pdf_sha256, entry_mode, parser_version, score,
--     general_rank, general_participants,
--     subjects: [{code, questions, correct, wrong, wrong_questions[], blank_questions[]}],
--     outcomes: [{subject_code, row_no, text, questions, correct, wrong, success_pct, is_consistent}]}
-- Boş ve net sunucuda yeniden hesaplanır; istemcinin hesabına güvenilmez.
create or replace function public.create_exam(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; s jsonb; o jsonb; v_q int; v_c int; v_w int; v_mode text := p->>'entry_mode';
  v_sha text := p->>'pdf_sha256';
begin
  if not app.is_active_user() then raise exception 'Oturum geçersiz.' using errcode = '42501'; end if;
  if v_mode not in ('parsed', 'manual', 'pdf_only') then
    raise exception 'Geçersiz giriş türü.' using errcode = 'check_violation';
  end if;
  if p->>'pdf_path' is distinct from 'exams/' || v_sha || '.pdf' then
    raise exception 'PDF yolu dosya özetiyle uyuşmuyor.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.exams where pdf_sha256 = v_sha) then
    raise exception 'Bu PDF daha önce yüklenmiş.' using errcode = 'unique_violation';
  end if;
  if v_mode = 'parsed' and jsonb_array_length(coalesce(p->'subjects', '[]')) <> 6 then
    raise exception 'Okunan denemede altı dersin sonucu olmalı.' using errcode = 'check_violation';
  end if;
  if v_mode = 'manual' and jsonb_array_length(coalesce(p->'subjects', '[]')) = 0 then
    raise exception 'En az bir dersin sonucunu girin.' using errcode = 'check_violation';
  end if;
  if v_mode = 'pdf_only' and jsonb_array_length(coalesce(p->'subjects', '[]')) > 0 then
    raise exception 'Yalnızca PDF kaydında ders sonucu olmaz.' using errcode = 'check_violation';
  end if;

  insert into public.exams (title, publisher, exam_date, pdf_path, pdf_sha256, entry_mode, parser_version,
                            score, general_rank, general_participants, uploaded_by)
  values (trim(p->>'title'), nullif(trim(p->>'publisher'), ''), (p->>'exam_date')::date, p->>'pdf_path', v_sha,
          v_mode, case when v_mode = 'parsed' then p->>'parser_version' end,
          (p->>'score')::numeric, (p->>'general_rank')::int, (p->>'general_participants')::int, auth.uid())
  returning id into v_id;

  for s in select * from jsonb_array_elements(coalesce(p->'subjects', '[]')) loop
    select lgs_questions into v_q from public.subjects where code = s->>'code';
    if v_q is null then raise exception 'Bilinmeyen ders: %', s->>'code' using errcode = 'check_violation'; end if;
    v_c := (s->>'correct')::int;
    v_w := (s->>'wrong')::int;
    if v_c < 0 or v_w < 0 or v_c + v_w > v_q then
      raise exception '% için doğru + yanlış, soru sayısını (%) aşamaz.', s->>'code', v_q using errcode = 'check_violation';
    end if;
    insert into public.exam_subject_results (exam_id, subject_code, questions, correct, wrong, blank, net,
                                             wrong_questions, blank_questions)
    values (v_id, s->>'code', v_q, v_c, v_w, v_q - v_c - v_w, round(v_c - v_w / 3.0, 2),
            coalesce(array(select jsonb_array_elements_text(s->'wrong_questions')::smallint), '{}'),
            coalesce(array(select jsonb_array_elements_text(s->'blank_questions')::smallint), '{}'));
  end loop;

  if v_mode = 'parsed' then
    for o in select * from jsonb_array_elements(coalesce(p->'outcomes', '[]')) loop
      insert into public.exam_outcomes (exam_id, subject_code, row_no, text, questions, correct, wrong, success_pct, is_consistent)
      values (v_id, o->>'subject_code', (o->>'row_no')::int, o->>'text', (o->>'questions')::int, (o->>'correct')::int,
              (o->>'wrong')::int, (o->>'success_pct')::numeric, coalesce((o->>'is_consistent')::boolean, true));
    end loop;
  end if;
  return v_id;
end;
$$;

create or replace function app.can_edit_exam(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_admin() or exists (
    select 1 from public.exams where id = p_id and uploaded_by = auth.uid() and app.is_active_user()
  );
$$;

create or replace function public.update_exam(p_id uuid, p_title text, p_publisher text, p_exam_date date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.can_edit_exam(p_id) then
    raise exception 'Denemeyi yalnızca yükleyen kişi veya yönetici veli düzenleyebilir.' using errcode = '42501';
  end if;
  update public.exams set title = trim(p_title), publisher = nullif(trim(p_publisher), ''), exam_date = p_exam_date
   where id = p_id;
end;
$$;

-- Kaydı siler, PDF yolunu döndürür (istemci dosyayı depodan siler)
create or replace function public.delete_exam(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  if not app.can_edit_exam(p_id) then
    raise exception 'Denemeyi yalnızca yükleyen kişi veya yönetici veli silebilir.' using errcode = '42501';
  end if;
  delete from public.exams where id = p_id returning pdf_path into v_path;
  return v_path;
end;
$$;

-- ── Ödevler ────────────────────────────────────────────────────────────

-- Bir günün planlanan toplam yükü (dakika), isteğe bağlı olarak bir ödev hariç
create or replace function app.day_load(p_date date, p_exclude_assignment uuid default null) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(t.estimated_minutes), 0)::int
    from public.assignment_tasks t
   where t.planned_date = p_date and t.assignment_id is distinct from p_exclude_assignment;
$$;

-- Etkin kapasite: kapasitenin %85'i (tampon, P4)
create or replace function app.effective_capacity(p_date date) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select floor(minutes * 0.85)::int from public.study_capacity
                    where weekday = extract(isodow from p_date)), 0);
$$;

-- p: {id?, subject_code, title, description, source, question_count, due_date, priority,
--     tasks: [{planned_date, question_count, estimated_minutes}]}
-- Düzenlemede tamamlanmış görevler korunur; yapılmamış/bitirilemeyen görevler yeni planla değiştirilir.
create or replace function public.save_assignment(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p->>'id')::uuid; v_owner uuid; t jsonb; v_due date := (p->>'due_date')::date;
  v_mode text; v_date date; v_new int; v_over text := '';
begin
  perform app.require_role('teacher');
  if not exists (select 1 from public.teacher_subjects
                  where teacher_id = auth.uid() and subject_code = p->>'subject_code') then
    raise exception 'Bu derse ödev veremezsiniz; size atanmış branş değil.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p->'tasks', '[]')) = 0 and v_id is null then
    raise exception 'Ödev en az bir güne planlanmalı.' using errcode = 'check_violation';
  end if;

  for t in select * from jsonb_array_elements(coalesce(p->'tasks', '[]')) loop
    if (t->>'planned_date')::date < app.today() then
      raise exception 'Geçmiş bir güne görev planlanamaz.' using errcode = 'check_violation';
    end if;
  end loop;

  if v_id is null then
    insert into public.assignments (teacher_id, subject_code, title, description, source, question_count,
                                    estimated_minutes, due_date, priority)
    values (auth.uid(), p->>'subject_code', trim(p->>'title'), nullif(trim(p->>'description'), ''),
            nullif(trim(p->>'source'), ''), (p->>'question_count')::int, 5, v_due, coalesce(p->>'priority', 'normal'))
    returning id into v_id;
  else
    select teacher_id into v_owner from public.assignments where id = v_id for update;
    if v_owner is distinct from auth.uid() then
      raise exception 'Yalnızca kendi ödevinizi düzenleyebilirsiniz.' using errcode = '42501';
    end if;
    if exists (select 1 from public.assignment_tasks where assignment_id = v_id and status = 'done' and planned_date > v_due) then
      raise exception 'Tamamlanmış görevlerden sonra gelen bir teslim tarihi seçin.' using errcode = 'check_violation';
    end if;
    update public.assignments
       set subject_code = p->>'subject_code', title = trim(p->>'title'),
           description = nullif(trim(p->>'description'), ''), source = nullif(trim(p->>'source'), ''),
           question_count = (p->>'question_count')::int, due_date = v_due,
           priority = coalesce(p->>'priority', 'normal')
     where id = v_id;
    delete from public.assignment_tasks where assignment_id = v_id and status <> 'done';
  end if;

  for t in select * from jsonb_array_elements(coalesce(p->'tasks', '[]')) loop
    insert into public.assignment_tasks (assignment_id, planned_date, question_count, estimated_minutes)
    values (v_id, (t->>'planned_date')::date, (t->>'question_count')::int, (t->>'estimated_minutes')::int);
  end loop;

  update public.assignments
     set estimated_minutes = greatest(5, coalesce((select sum(estimated_minutes) from public.assignment_tasks where assignment_id = v_id), 5))
   where id = v_id;

  -- Kapasite engel modunda: bu ödevin dokunduğu günlerde etkin kapasite aşılamaz
  select capacity_mode into v_mode from public.settings where id;
  if v_mode = 'block' then
    for v_date in select distinct planned_date from public.assignment_tasks where assignment_id = v_id and status <> 'done' loop
      v_new := app.day_load(v_date);
      if v_new > app.effective_capacity(v_date) then
        v_over := v_over || to_char(v_date, 'DD.MM') || ' ';
      end if;
    end loop;
    if v_over <> '' then
      raise exception 'Kapasite aşılıyor: %. Ödevi başka günlere dağıtın veya soru sayısını azaltın.', trim(v_over)
        using errcode = 'check_violation';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_assignment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('teacher');
  delete from public.assignments where id = p_id and teacher_id = auth.uid();
  if not found then raise exception 'Yalnızca kendi ödevinizi silebilirsiniz.' using errcode = '42501'; end if;
end;
$$;

create or replace function public.check_assignment(p_id uuid, p_checked boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('teacher');
  update public.assignments
     set teacher_checked_at = case when p_checked then now() end,
         teacher_note = nullif(trim(p_note), '')
   where id = p_id and teacher_id = auth.uid();
  if not found then raise exception 'Yalnızca kendi ödevinizi kontrol edebilirsiniz.' using errcode = '42501'; end if;
end;
$$;

-- Öğrenci görevini işaretler. "Bitiremedim" bir sebep ister; bu bilgi öğretmene yük sinyalidir (P3).
create or replace function public.set_task_status(p_task_id uuid, p_status text, p_difficulty text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  if p_status = 'not_finished' and p_reason is null then
    raise exception 'Bitiremediğin görev için bir sebep seç.' using errcode = 'check_violation';
  end if;
  update public.assignment_tasks
     set status = p_status,
         difficulty = case when p_status = 'done' then p_difficulty end,
         not_finished_reason = case when p_status = 'not_finished' then p_reason end,
         completed_at = case when p_status = 'done' then now() end
   where id = p_task_id;
  if not found then raise exception 'Görev bulunamadı.' using errcode = 'no_data_found'; end if;
end;
$$;

create or replace function public.reorder_tasks(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  update public.assignment_tasks t set student_order = x.ord
    from unnest(p_ids) with ordinality as x(id, ord)
   where t.id = x.id;
end;
$$;

-- ── Koordinasyon talepleri ─────────────────────────────────────────────

create or replace function public.create_request(p_assignment_id uuid, p_kind text, p_message text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.require_role('parent', 'teacher');
  if exists (select 1 from public.assignments where id = p_assignment_id and teacher_id = auth.uid()) then
    raise exception 'Kendi ödeviniz için talep oluşturmanıza gerek yok; ödevi doğrudan düzenleyebilirsiniz.' using errcode = 'check_violation';
  end if;
  insert into public.coordination_requests (assignment_id, from_user, kind, message)
  values (p_assignment_id, auth.uid(), p_kind, trim(p_message)) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.respond_request(p_id uuid, p_status text, p_response text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('teacher');
  if p_status not in ('accepted', 'declined') then
    raise exception 'Geçersiz yanıt.' using errcode = 'check_violation';
  end if;
  update public.coordination_requests r
     set status = p_status, response = nullif(trim(p_response), ''), responded_at = now()
   where r.id = p_id and r.status = 'pending'
     and exists (select 1 from public.assignments a where a.id = r.assignment_id and a.teacher_id = auth.uid());
  if not found then raise exception 'Bu talebi yalnızca ödevin sahibi yanıtlayabilir.' using errcode = '42501'; end if;
end;
$$;

create or replace function public.withdraw_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.coordination_requests set status = 'withdrawn'
   where id = p_id and from_user = auth.uid() and status = 'pending' and app.is_active_user();
  if not found then raise exception 'Yalnızca kendi bekleyen talebinizi geri çekebilirsiniz.' using errcode = '42501'; end if;
end;
$$;

-- ── Tebrik notu, yansıtma, sözler ──────────────────────────────────────

create or replace function public.send_kudos(p_message text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('parent', 'teacher');
  insert into public.kudos (from_user, message) values (auth.uid(), trim(p_message));
end;
$$;

create or replace function public.mark_kudos_seen() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  update public.kudos set seen_at = now() where seen_at is null;
end;
$$;

create or replace function public.save_reflection(p_week_start date, p_best text, p_change text, p_shared boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  insert into public.weekly_reflections (week_start, best_thing, change_next, shared_with_parents)
  values (p_week_start, nullif(trim(p_best), ''), nullif(trim(p_change), ''), p_shared)
  on conflict (week_start) do update
    set best_thing = excluded.best_thing, change_next = excluded.change_next,
        shared_with_parents = excluded.shared_with_parents;
end;
$$;

create or replace function public.save_quote(p_id int, p_text text, p_author text, p_tag text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_id is null then
    insert into public.quotes (text, author, tag, is_active) values (trim(p_text), nullif(trim(p_author), ''), p_tag, p_active);
  else
    update public.quotes set text = trim(p_text), author = nullif(trim(p_author), ''), tag = p_tag, is_active = p_active
     where id = p_id;
  end if;
end;
$$;

-- ── İzinler ────────────────────────────────────────────────────────────
-- Yazma fonksiyonları public şemasındadır (Supabase API'si public'i açar); yardımcılar app şemasında kalır.
-- Supabase yeni fonksiyonlara anon için de izin verir; burada açıkça geri alınır.
revoke all on all functions in schema app from public;
grant execute on function
  app.today(), app.my_role(), app.is_active_user(), app.is_admin(), app.can_edit_exam(uuid),
  app.day_load(date, uuid), app.effective_capacity(date)
to authenticated;
revoke all on function
  public.mark_password_changed(), public.ack_privacy(),
  public.update_student_prefs(boolean, boolean), public.update_settings(date, date, boolean, text), public.save_capacity(jsonb),
  public.save_target_school(uuid, text, boolean, numeric, numeric, text), public.delete_target_school(uuid),
  public.create_exam(jsonb), public.update_exam(uuid, text, text, date), public.delete_exam(uuid),
  public.save_assignment(jsonb), public.delete_assignment(uuid), public.check_assignment(uuid, boolean, text),
  public.set_task_status(uuid, text, text, text), public.reorder_tasks(uuid[]),
  public.create_request(uuid, text, text), public.respond_request(uuid, text, text), public.withdraw_request(uuid),
  public.send_kudos(text), public.mark_kudos_seen(), public.save_reflection(date, text, text, boolean),
  public.save_quote(int, text, text, text, boolean)
from public, anon;
grant execute on function
  public.mark_password_changed(), public.ack_privacy(),
  public.update_student_prefs(boolean, boolean), public.update_settings(date, date, boolean, text), public.save_capacity(jsonb),
  public.save_target_school(uuid, text, boolean, numeric, numeric, text), public.delete_target_school(uuid),
  public.create_exam(jsonb), public.update_exam(uuid, text, text, date), public.delete_exam(uuid),
  public.save_assignment(jsonb), public.delete_assignment(uuid), public.check_assignment(uuid, boolean, text),
  public.set_task_status(uuid, text, text, text), public.reorder_tasks(uuid[]),
  public.create_request(uuid, text, text), public.respond_request(uuid, text, text), public.withdraw_request(uuid),
  public.send_kudos(text), public.mark_kudos_seen(), public.save_reflection(date, text, text, boolean),
  public.save_quote(int, text, text, text, boolean)
to authenticated;
