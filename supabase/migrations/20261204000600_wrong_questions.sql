-- LGS Aile Platformu · yanlış soru döngüsü ve aralıklı tekrar
--
-- Döngü: denemeden otomatik tespit (veya kitaptan elle ekleme) → öğrenci soru fotoğrafı ekler → hocasına sorar
-- → branş öğretmeni açıklar ve "tekrar çöz" der → öğrenci yeniden çözer → öğretmen onaylar
-- → 3, 7 ve 15 gün sonra tekrar → kalıcı.
--
-- Durumlar:
--   new        fotoğraf bekleniyor (denemeden otomatik ya da yeni eklendi)
--   ready      fotoğraf var, öğrenci henüz sormadı
--   asked      öğretmen incelemesi bekleniyor
--   explained  öğretmen açıkladı; öğrencinin yeniden çözmesi bekleniyor
--   resolved   öğrenci yeniden çözdü; öğretmen kontrolü bekleniyor
--   mastered   öğretmen onayladı; tekrarlar planlandı
--   retained   bütün tekrarlar başarıyla bitti (kalıcı)
--   dismissed  öğretmen gerekçeyle takip dışı bıraktı
-- Bir sorunun çözülmesi, kazanımın öğrenildiği anlamına gelmez; kazanım kararları ayrı tutulur.

create table public.wrong_questions (
  id                   uuid primary key default gen_random_uuid(),
  subject_code         text not null references public.subjects (code),
  source               text not null check (source in ('exam', 'manual')),
  exam_id              uuid references public.exams (id) on delete set null,
  question_no          smallint check (question_no is null or question_no between 1 and 200),
  kind                 text not null check (kind in ('wrong', 'blank', 'manual')),
  source_note          text check (source_note is null or length(source_note) <= 200),
  status               text not null default 'new'
                         check (status in ('new', 'ready', 'asked', 'explained', 'resolved', 'mastered', 'retained', 'dismissed')),
  student_reason       text check (student_reason in ('topic', 'rule', 'calculation', 'attention', 'misread', 'time', 'method', 'two_options', 'no_idea', 'other')),
  teacher_reason       text check (teacher_reason in ('topic', 'rule', 'calculation', 'attention', 'misread', 'time', 'method', 'two_options', 'no_idea', 'other')),
  student_note         text check (student_note is null or length(student_note) <= 500),
  teacher_explanation  text check (teacher_explanation is null or length(teacher_explanation) <= 2000),
  resource_url         text check (resource_url is null or resource_url ~ '^https?://'),
  outcome_text         text check (outcome_text is null or length(outcome_text) <= 300),
  dismiss_reason       text check (dismiss_reason is null or length(dismiss_reason) <= 300),
  asked_at             timestamptz,
  approved_at          timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index wrong_questions_exam_question on public.wrong_questions (exam_id, subject_code, question_no)
  where exam_id is not null and question_no is not null;
create index wrong_questions_status_idx on public.wrong_questions (status);
create index wrong_questions_subject_idx on public.wrong_questions (subject_code);

create table public.wrong_question_photos (
  id                 uuid primary key default gen_random_uuid(),
  wrong_question_id  uuid not null references public.wrong_questions (id) on delete cascade,
  kind               text not null check (kind in ('question', 'student_solution', 'teacher_solution', 'resolve')),
  path               text not null unique,
  uploaded_by        uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now()
);
create index wrong_question_photos_wq_idx on public.wrong_question_photos (wrong_question_id);

create table public.wrong_question_events (
  id                 bigserial primary key,
  wrong_question_id  uuid not null references public.wrong_questions (id) on delete cascade,
  actor              uuid references public.profiles (id) on delete set null,
  action             text not null,
  note               text,
  created_at         timestamptz not null default now()
);
create index wrong_question_events_wq_idx on public.wrong_question_events (wrong_question_id);

create table public.wrong_question_reviews (
  id                 uuid primary key default gen_random_uuid(),
  wrong_question_id  uuid not null references public.wrong_questions (id) on delete cascade,
  step               smallint not null check (step between 1 and 3),
  due_date           date not null,
  status             text not null default 'pending' check (status in ('pending', 'ok', 'again', 'cancelled')),
  done_at            timestamptz
);
create index wrong_question_reviews_due_idx on public.wrong_question_reviews (due_date) where status = 'pending';

create trigger wrong_questions_touch before update on public.wrong_questions for each row execute function app.trg_touch();

-- Tekrar aralıkları (gün)
create or replace function app.review_intervals() returns int[]
language sql immutable set search_path = '' as $$ select array[3, 7, 15]; $$;

-- Dinlenme gününe denk gelen tarihi bir sonraki çalışma gününe kaydırır
create or replace function app.next_study_day(p date) returns date
language plpgsql stable security definer set search_path = '' as $$
declare d date := p; i int := 0;
begin
  while i < 7 and exists (select 1 from public.study_capacity where weekday = extract(isodow from d) and is_rest_day) loop
    d := d + 1; i := i + 1;
  end loop;
  return d;
end;
$$;

-- ── Görünürlük: öğrenci ve veliler hepsini, öğretmen yalnızca kendi branşını görür ──
create or replace function app.can_see_subject(p_subject text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case app.my_role()
    when 'student' then true
    when 'parent' then true
    when 'teacher' then exists (select 1 from public.teacher_subjects where teacher_id = auth.uid() and subject_code = p_subject)
    else false
  end;
$$;

create or replace function app.can_see_wq(p_wq uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.wrong_questions w where w.id = p_wq and app.can_see_subject(w.subject_code));
$$;

alter table public.wrong_questions        enable row level security;
alter table public.wrong_question_photos  enable row level security;
alter table public.wrong_question_events  enable row level security;
alter table public.wrong_question_reviews enable row level security;
revoke all on public.wrong_questions, public.wrong_question_photos, public.wrong_question_events, public.wrong_question_reviews from anon, authenticated;
grant select on public.wrong_questions, public.wrong_question_photos, public.wrong_question_events, public.wrong_question_reviews to authenticated;

create policy read_visible on public.wrong_questions for select to authenticated using (app.can_see_subject(subject_code));
create policy read_visible on public.wrong_question_photos for select to authenticated using (app.can_see_wq(wrong_question_id));
create policy read_visible on public.wrong_question_events for select to authenticated using (app.can_see_wq(wrong_question_id));
create policy read_visible on public.wrong_question_reviews for select to authenticated using (app.can_see_wq(wrong_question_id));

-- ── Denemeden otomatik kayıt ──
create or replace function app.trg_exam_result_wrong_questions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; q smallint;
begin
  foreach q in array new.wrong_questions loop
    insert into public.wrong_questions (subject_code, source, exam_id, question_no, kind)
    values (new.subject_code, 'exam', new.exam_id, q, 'wrong')
    on conflict do nothing returning id into v_id;
    if v_id is not null then
      insert into public.wrong_question_events (wrong_question_id, actor, action) values (v_id, null, 'created');
    end if;
  end loop;
  foreach q in array new.blank_questions loop
    insert into public.wrong_questions (subject_code, source, exam_id, question_no, kind)
    values (new.subject_code, 'exam', new.exam_id, q, 'blank')
    on conflict do nothing returning id into v_id;
    if v_id is not null then
      insert into public.wrong_question_events (wrong_question_id, actor, action) values (v_id, null, 'created');
    end if;
  end loop;
  return new;
end;
$$;
create trigger exam_results_wrong_questions after insert on public.exam_subject_results
  for each row execute function app.trg_exam_result_wrong_questions();

-- Daha önce yüklenmiş denemeler için bir kez
insert into public.wrong_questions (subject_code, source, exam_id, question_no, kind)
select r.subject_code, 'exam', r.exam_id, q, 'wrong' from public.exam_subject_results r, unnest(r.wrong_questions) q
on conflict do nothing;
insert into public.wrong_questions (subject_code, source, exam_id, question_no, kind)
select r.subject_code, 'exam', r.exam_id, q, 'blank' from public.exam_subject_results r, unnest(r.blank_questions) q
on conflict do nothing;

-- ── Yardımcılar ──
create or replace function app.wq_lock(p_wq uuid) returns public.wrong_questions
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  select * into w from public.wrong_questions where id = p_wq for update;
  if w.id is null or not app.can_see_subject(w.subject_code) then
    raise exception 'Soru bulunamadı.' using errcode = 'no_data_found';
  end if;
  return w;
end;
$$;

create or replace function app.wq_log(p_wq uuid, p_action text, p_note text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.wrong_question_events (wrong_question_id, actor, action, note) values (p_wq, auth.uid(), p_action, nullif(trim(p_note), ''));
$$;

create or replace function app.require_teacher_of(p_subject text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if app.my_role() is distinct from 'teacher'
     or not exists (select 1 from public.teacher_subjects where teacher_id = auth.uid() and subject_code = p_subject) then
    raise exception 'Bu soruyu yalnızca dersin öğretmeni değerlendirebilir.' using errcode = '42501';
  end if;
end;
$$;

-- ── Öğrenci işlemleri ──

-- Kitaptan, ödevden veya numarası bilinmeyen deneme sorusundan elle ekleme
create or replace function public.wq_create_manual(p_subject text, p_source_note text, p_exam_id uuid, p_question_no int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.require_role('student');
  if p_exam_id is not null and p_question_no is not null and exists (
    select 1 from public.wrong_questions where exam_id = p_exam_id and subject_code = p_subject and question_no = p_question_no
  ) then
    raise exception 'Bu deneme sorusu listende zaten var.' using errcode = 'unique_violation';
  end if;
  insert into public.wrong_questions (subject_code, source, exam_id, question_no, kind, source_note)
  values (p_subject, case when p_exam_id is null then 'manual' else 'exam' end, p_exam_id, p_question_no, 'manual', nullif(trim(p_source_note), ''))
  returning id into v_id;
  perform app.wq_log(v_id, 'created');
  return v_id;
end;
$$;

-- Fotoğraf kaydı. Dosya önce depoya yüklenir: wq/<soru-id>/<rastgele>.jpg
create or replace function public.wq_add_photo(p_wq uuid, p_kind text, p_path text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions; v_id uuid;
begin
  w := app.wq_lock(p_wq);
  if p_kind = 'teacher_solution' then
    perform app.require_teacher_of(w.subject_code);
  elsif p_kind in ('question', 'student_solution', 'resolve') then
    perform app.require_role('student');
  else
    raise exception 'Geçersiz fotoğraf türü.' using errcode = 'check_violation';
  end if;
  if p_path !~ ('^wq/' || p_wq::text || '/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$') then
    raise exception 'Geçersiz dosya yolu.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.wrong_question_photos where wrong_question_id = p_wq) >= 8 then
    raise exception 'Bir soruya en fazla 8 fotoğraf eklenebilir.' using errcode = 'check_violation';
  end if;
  insert into public.wrong_question_photos (wrong_question_id, kind, path, uploaded_by)
  values (p_wq, p_kind, p_path, auth.uid()) returning id into v_id;
  if p_kind = 'question' and w.status = 'new' then
    update public.wrong_questions set status = 'ready' where id = p_wq;
  end if;
  perform app.wq_log(p_wq, 'photo_' || p_kind);
  return v_id;
end;
$$;

-- Fotoğrafı kaldırır, depodan silinmesi için yolunu döndürür
create or replace function public.wq_remove_photo(p_photo uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_path text; v_wq uuid;
begin
  delete from public.wrong_question_photos
   where id = p_photo and (uploaded_by = auth.uid() or app.is_admin()) and app.is_active_user()
  returning path, wrong_question_id into v_path, v_wq;
  if v_path is null then raise exception 'Yalnızca kendi eklediğin fotoğrafı kaldırabilirsin.' using errcode = '42501'; end if;
  update public.wrong_questions w set status = 'new'
   where w.id = v_wq and w.status = 'ready'
     and not exists (select 1 from public.wrong_question_photos p where p.wrong_question_id = v_wq and p.kind = 'question');
  return v_path;
end;
$$;

create or replace function public.wq_set_student_reason(p_wq uuid, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('student');
  perform app.wq_lock(p_wq);
  update public.wrong_questions set student_reason = p_reason, student_note = nullif(trim(p_note), '') where id = p_wq;
end;
$$;

create or replace function public.wq_ask_help(p_wq uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  perform app.require_role('student');
  w := app.wq_lock(p_wq);
  if w.status not in ('ready', 'explained', 'resolved') then
    raise exception 'Önce sorunun fotoğrafını ekle.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.wrong_question_photos where wrong_question_id = p_wq and kind = 'question') then
    raise exception 'Öğretmenin görebilmesi için önce sorunun fotoğrafını ekle.' using errcode = 'check_violation';
  end if;
  update public.wrong_questions set status = 'asked', asked_at = now(),
         student_note = coalesce(nullif(trim(p_note), ''), student_note)
   where id = p_wq;
  perform app.wq_log(p_wq, 'asked', p_note);
end;
$$;

-- Öğrenci soruyu yeniden çözdüğünü bildirir (öğretmen kontrolüne gider)
create or replace function public.wq_submit_resolve(p_wq uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  perform app.require_role('student');
  w := app.wq_lock(p_wq);
  if w.status not in ('ready', 'explained') then
    raise exception 'Bu soru şu an yeniden çözüm beklemiyor.' using errcode = 'check_violation';
  end if;
  update public.wrong_questions set status = 'resolved' where id = p_wq;
  perform app.wq_log(p_wq, 'resolved', p_note);
end;
$$;

-- Tekrar sonucu. Başarılıysa sıradaki tekrar bekler; son tekrar da başarılıysa soru kalıcı olur.
-- "Yine zorlandım" denirse kalan tekrarlar iptal edilir ve soru öğretmenin incelemesine döner.
create or replace function public.wq_review_result(p_review uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.wrong_question_reviews;
begin
  perform app.require_role('student');
  select * into r from public.wrong_question_reviews where id = p_review for update;
  if r.id is null or r.status <> 'pending' then raise exception 'Tekrar bulunamadı.' using errcode = 'no_data_found'; end if;
  if r.due_date > app.today() then raise exception 'Bu tekrarın günü henüz gelmedi.' using errcode = 'check_violation'; end if;
  perform app.wq_lock(r.wrong_question_id);
  update public.wrong_question_reviews set status = case when p_ok then 'ok' else 'again' end, done_at = now() where id = p_review;
  if p_ok then
    perform app.wq_log(r.wrong_question_id, 'review_ok', r.step::text);
    if not exists (select 1 from public.wrong_question_reviews where wrong_question_id = r.wrong_question_id and status = 'pending') then
      update public.wrong_questions set status = 'retained' where id = r.wrong_question_id;
      perform app.wq_log(r.wrong_question_id, 'retained');
    end if;
  else
    update public.wrong_question_reviews set status = 'cancelled' where wrong_question_id = r.wrong_question_id and status = 'pending';
    update public.wrong_questions set status = 'asked', asked_at = now() where id = r.wrong_question_id;
    perform app.wq_log(r.wrong_question_id, 'review_again', r.step::text);
  end if;
end;
$$;

-- ── Öğretmen işlemleri (yalnızca kendi branşı) ──

-- Açıklama, kaynak, hata sebebi ve kazanım; p_request_resolve ise öğrenciden yeniden çözmesi istenir
create or replace function public.wq_teacher_update(
  p_wq uuid, p_explanation text, p_resource_url text, p_teacher_reason text, p_outcome text, p_request_resolve boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  w := app.wq_lock(p_wq);
  perform app.require_teacher_of(w.subject_code);
  update public.wrong_questions
     set teacher_explanation = nullif(trim(p_explanation), ''), resource_url = nullif(trim(p_resource_url), ''),
         teacher_reason = p_teacher_reason, outcome_text = nullif(trim(p_outcome), ''),
         status = case when p_request_resolve and status in ('new', 'ready', 'asked', 'resolved') then 'explained' else status end
   where id = p_wq;
  perform app.wq_log(p_wq, case when p_request_resolve then 'explained' else 'teacher_note' end);
end;
$$;

-- Onay: soru öğrenildi kabul edilir ve 3, 7, 15 gün sonrasına tekrar planlanır
create or replace function public.wq_approve(p_wq uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions; v_days int[] := app.review_intervals(); i int;
begin
  w := app.wq_lock(p_wq);
  perform app.require_teacher_of(w.subject_code);
  if w.status not in ('resolved', 'explained', 'asked', 'ready') then
    raise exception 'Bu soru onay beklemiyor.' using errcode = 'check_violation';
  end if;
  update public.wrong_question_reviews set status = 'cancelled' where wrong_question_id = p_wq and status = 'pending';
  for i in 1 .. array_length(v_days, 1) loop
    insert into public.wrong_question_reviews (wrong_question_id, step, due_date)
    values (p_wq, i, app.next_study_day(app.today() + v_days[i]));
  end loop;
  update public.wrong_questions set status = 'mastered', approved_at = now() where id = p_wq;
  perform app.wq_log(p_wq, 'approved');
end;
$$;

-- Yeniden çözüm yeterli değilse öğrenciye geri gönderir
create or replace function public.wq_return(p_wq uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  w := app.wq_lock(p_wq);
  perform app.require_teacher_of(w.subject_code);
  if w.status <> 'resolved' then raise exception 'Bu soru kontrol beklemiyor.' using errcode = 'check_violation'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Öğrenciye kısa bir not yazın.' using errcode = 'check_violation'; end if;
  update public.wrong_questions set status = 'explained' where id = p_wq;
  perform app.wq_log(p_wq, 'returned', p_note);
end;
$$;

create or replace function public.wq_dismiss(p_wq uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  w := app.wq_lock(p_wq);
  perform app.require_teacher_of(w.subject_code);
  if coalesce(trim(p_reason), '') = '' then raise exception 'Takip dışı bırakma gerekçesini yazın.' using errcode = 'check_violation'; end if;
  update public.wrong_question_reviews set status = 'cancelled' where wrong_question_id = p_wq and status = 'pending';
  update public.wrong_questions set status = 'dismissed', dismiss_reason = trim(p_reason) where id = p_wq;
  perform app.wq_log(p_wq, 'dismissed', p_reason);
end;
$$;

-- Takip dışı bırakılan soruyu geri alır
create or replace function public.wq_reopen(p_wq uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions;
begin
  w := app.wq_lock(p_wq);
  perform app.require_teacher_of(w.subject_code);
  if w.status <> 'dismissed' then raise exception 'Bu soru takip dışı değil.' using errcode = 'check_violation'; end if;
  update public.wrong_questions
     set status = case when exists (select 1 from public.wrong_question_photos where wrong_question_id = p_wq and kind = 'question') then 'ready' else 'new' end,
         dismiss_reason = null
   where id = p_wq;
  perform app.wq_log(p_wq, 'reopened');
end;
$$;

-- ── Fotoğraf deposu ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-photos', 'question-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy question_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'question-photos' and name ~ '^wq/[0-9a-f-]{36}/' and app.can_see_wq((split_part(name, '/', 2))::uuid));

create policy question_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'question-photos'
    and name ~ '^wq/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$'
    and app.my_role() in ('student', 'teacher')
    and app.can_see_wq((split_part(name, '/', 2))::uuid)
  );

create policy question_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'question-photos' and app.is_active_user()
    and (app.is_admin() or (owner_id = auth.uid()::text
         and not exists (select 1 from public.wrong_question_photos p where p.path = storage.objects.name)))
  );

-- ── İzinler ──
revoke all on function
  app.review_intervals(), app.next_study_day(date), app.can_see_subject(text), app.can_see_wq(uuid),
  app.wq_lock(uuid), app.wq_log(uuid, text, text), app.require_teacher_of(text)
from public;
grant execute on function app.can_see_subject(text), app.can_see_wq(uuid) to authenticated;

revoke all on function
  public.wq_create_manual(text, text, uuid, int), public.wq_add_photo(uuid, text, text), public.wq_remove_photo(uuid),
  public.wq_set_student_reason(uuid, text, text), public.wq_ask_help(uuid, text), public.wq_submit_resolve(uuid, text),
  public.wq_review_result(uuid, boolean), public.wq_teacher_update(uuid, text, text, text, text, boolean),
  public.wq_approve(uuid), public.wq_return(uuid, text), public.wq_dismiss(uuid, text), public.wq_reopen(uuid)
from public, anon;
grant execute on function
  public.wq_create_manual(text, text, uuid, int), public.wq_add_photo(uuid, text, text), public.wq_remove_photo(uuid),
  public.wq_set_student_reason(uuid, text, text), public.wq_ask_help(uuid, text), public.wq_submit_resolve(uuid, text),
  public.wq_review_result(uuid, boolean), public.wq_teacher_update(uuid, text, text, text, text, boolean),
  public.wq_approve(uuid), public.wq_return(uuid, text), public.wq_dismiss(uuid, text), public.wq_reopen(uuid)
to authenticated;
