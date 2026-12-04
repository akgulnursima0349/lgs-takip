-- LGS Aile Platformu · kazanım geliştirme dosyaları, kontrol testleri ve özel ders kayıtları
--
-- Kazanım dosyası, bir kazanımdaki eksikliğe yapılan bütün çalışmayı tek yerde toplar:
-- tespit edildiği deneme, bağlı yanlış sorular, özel ders kayıtları, notlar ve kontrol testleri.
-- Durumlar: open (açıldı) → working (çalışılıyor) → checking (kontrol testi yapıldı) → resolved (giderildi)
--           resolved → reopened (sonraki denemede yine düşük çıktı) → working …
-- "Giderildi" kararı yalnızca öğretmendedir ve şu koşulları ister:
--   - son çalışmadan sonra, farklı sorularla yapılmış bir kontrol testi
--   - testte en az mastery_min_questions soru ve en az mastery_threshold başarı
--   - dosyaya bağlı yanlış soruların hepsi onaylanmış, kalıcı veya takip dışı
-- Aynı sorunun yeniden doğru çözülmesi tek başına kazanımın öğrenildiği anlamına gelmez.

alter table public.settings
  add column mastery_threshold smallint not null default 80 check (mastery_threshold between 50 and 100),
  add column mastery_min_questions smallint not null default 5 check (mastery_min_questions between 3 and 30);

-- Kazanım metinlerini karşılaştırmak için: Türkçe harfler, büyük-küçük harf ve fazla boşluk yok sayılır (veri tabanı yerel ayarından bağımsız)
create or replace function app.norm_outcome(t text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(translate(trim(t), 'İIıÜÖÇŞĞ', 'iiiüöçşğ'), '\s+', ' ', 'g'));
$$;

create table public.outcome_files (
  id              uuid primary key default gen_random_uuid(),
  subject_code    text not null references public.subjects (code),
  outcome_text    text not null check (length(trim(outcome_text)) between 3 and 300),
  status          text not null default 'open' check (status in ('open', 'working', 'checking', 'resolved', 'reopened')),
  source_exam_id  uuid references public.exams (id) on delete set null,
  baseline_pct    numeric(5,2) check (baseline_pct between 0 and 100),
  opened_by       uuid references public.profiles (id) on delete set null,
  resolved_at     timestamptz,
  resolved_by     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- Aynı ders ve kazanım için tek açık dosya
create unique index outcome_files_one_open on public.outcome_files (subject_code, app.norm_outcome(outcome_text)) where status <> 'resolved';
create trigger outcome_files_touch before update on public.outcome_files for each row execute function app.trg_touch();

create table public.outcome_file_events (
  id               bigserial primary key,
  outcome_file_id  uuid not null references public.outcome_files (id) on delete cascade,
  actor            uuid references public.profiles (id) on delete set null,
  action           text not null,
  kind             text check (kind in ('note', 'lesson', 'homework', 'review')),
  note             text check (note is null or length(note) <= 1000),
  created_at       timestamptz not null default clock_timestamp()
);
create index outcome_file_events_file_idx on public.outcome_file_events (outcome_file_id);

create table public.outcome_checks (
  id               uuid primary key default gen_random_uuid(),
  outcome_file_id  uuid not null references public.outcome_files (id) on delete cascade,
  check_date       date not null,
  question_count   smallint not null check (question_count between 1 and 100),
  correct          smallint not null check (correct >= 0),
  new_questions    boolean not null default true,
  note             text check (note is null or length(note) <= 500),
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default clock_timestamp(),
  check (correct <= question_count)
);
create index outcome_checks_file_idx on public.outcome_checks (outcome_file_id);

alter table public.wrong_questions add column outcome_file_id uuid references public.outcome_files (id) on delete set null;
create index wrong_questions_outcome_file_idx on public.wrong_questions (outcome_file_id);

create table public.lessons (
  id                uuid primary key default gen_random_uuid(),
  teacher_id        uuid not null references public.profiles (id) on delete cascade,
  subject_code      text not null references public.subjects (code),
  lesson_date       date not null,
  duration_minutes  smallint not null check (duration_minutes between 15 and 300),
  topics            text not null check (length(trim(topics)) between 1 and 1000),
  family_note       text check (family_note is null or length(family_note) <= 1000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index lessons_date_idx on public.lessons (lesson_date desc);
create trigger lessons_touch before update on public.lessons for each row execute function app.trg_touch();

create table public.lesson_items (
  lesson_id          uuid not null references public.lessons (id) on delete cascade,
  wrong_question_id  uuid references public.wrong_questions (id) on delete cascade,
  outcome_file_id    uuid references public.outcome_files (id) on delete cascade,
  check (num_nonnulls(wrong_question_id, outcome_file_id) = 1)
);
create unique index lesson_items_wq on public.lesson_items (lesson_id, wrong_question_id) where wrong_question_id is not null;
create unique index lesson_items_of on public.lesson_items (lesson_id, outcome_file_id) where outcome_file_id is not null;

-- ── Görünürlük (öğrenci ve veliler hepsini, öğretmen kendi branşını) ──
create or replace function app.can_see_outcome_file(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outcome_files f where f.id = p and app.can_see_subject(f.subject_code));
$$;
create or replace function app.can_see_lesson(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lessons l where l.id = p and app.can_see_subject(l.subject_code));
$$;

alter table public.outcome_files       enable row level security;
alter table public.outcome_file_events enable row level security;
alter table public.outcome_checks      enable row level security;
alter table public.lessons             enable row level security;
alter table public.lesson_items        enable row level security;
revoke all on public.outcome_files, public.outcome_file_events, public.outcome_checks, public.lessons, public.lesson_items from anon, authenticated;
grant select on public.outcome_files, public.outcome_file_events, public.outcome_checks, public.lessons, public.lesson_items to authenticated;

create policy read_visible on public.outcome_files       for select to authenticated using (app.can_see_subject(subject_code));
create policy read_visible on public.outcome_file_events for select to authenticated using (app.can_see_outcome_file(outcome_file_id));
create policy read_visible on public.outcome_checks      for select to authenticated using (app.can_see_outcome_file(outcome_file_id));
create policy read_visible on public.lessons             for select to authenticated using (app.can_see_subject(subject_code));
create policy read_visible on public.lesson_items        for select to authenticated using (app.can_see_lesson(lesson_id));

-- ── Yardımcılar ──
create or replace function app.of_lock(p uuid) returns public.outcome_files
language plpgsql security definer set search_path = '' as $$
declare f public.outcome_files;
begin
  select * into f from public.outcome_files where id = p for update;
  if f.id is null or not app.can_see_subject(f.subject_code) then
    raise exception 'Kazanım dosyası bulunamadı.' using errcode = 'no_data_found';
  end if;
  return f;
end;
$$;

create or replace function app.of_log(p uuid, p_action text, p_kind text default null, p_note text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.outcome_file_events (outcome_file_id, actor, action, kind, note) values (p, auth.uid(), p_action, p_kind, nullif(trim(p_note), ''));
$$;

-- Çalışma kaydı gelince açık veya yeniden açılmış dosya "çalışılıyor" olur
create or replace function app.of_mark_working(p uuid) returns void
language sql security definer set search_path = '' as $$
  update public.outcome_files set status = 'working' where id = p and status in ('open', 'reopened');
$$;

-- ── Kazanım dosyası işlemleri (yalnızca dersin öğretmeni) ──

-- Aynı kazanım için açık dosya varsa onu döndürür (mükerrer açık dosya yok)
create or replace function public.of_create(p_subject text, p_outcome text, p_source_exam uuid, p_baseline numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.require_teacher_of(p_subject);
  select id into v_id from public.outcome_files
   where subject_code = p_subject and app.norm_outcome(outcome_text) = app.norm_outcome(p_outcome) and status <> 'resolved';
  if v_id is not null then return v_id; end if;
  insert into public.outcome_files (subject_code, outcome_text, source_exam_id, baseline_pct, opened_by)
  values (p_subject, trim(p_outcome), p_source_exam, p_baseline, auth.uid()) returning id into v_id;
  perform app.of_log(v_id, 'opened');
  return v_id;
end;
$$;

create or replace function public.of_add_note(p_file uuid, p_kind text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.outcome_files;
begin
  f := app.of_lock(p_file);
  perform app.require_teacher_of(f.subject_code);
  if p_kind not in ('note', 'lesson', 'homework', 'review') then raise exception 'Geçersiz kayıt türü.' using errcode = 'check_violation'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Kısa bir açıklama yazın.' using errcode = 'check_violation'; end if;
  perform app.of_log(p_file, 'work', p_kind, p_note);
  perform app.of_mark_working(p_file);
end;
$$;

-- Yanlış soruyu dosyaya bağlar (null: bağı kaldırır); soru ve dosya aynı derste olmalı
create or replace function public.of_link_question(p_wq uuid, p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wrong_questions; f public.outcome_files;
begin
  w := app.wq_lock(p_wq);
  perform app.require_teacher_of(w.subject_code);
  if p_file is not null then
    f := app.of_lock(p_file);
    if f.subject_code <> w.subject_code then raise exception 'Soru ve kazanım aynı derste olmalı.' using errcode = 'check_violation'; end if;
  end if;
  update public.wrong_questions set outcome_file_id = p_file,
         outcome_text = coalesce(f.outcome_text, outcome_text)
   where id = p_wq;
  if p_file is not null then
    perform app.of_log(p_file, 'question_linked', null, null);
    perform app.of_mark_working(p_file);
  end if;
end;
$$;

-- Kontrol testi: aynı kazanımı ölçen farklı sorularla
create or replace function public.of_add_check(p_file uuid, p_date date, p_questions int, p_correct int, p_new_questions boolean, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.outcome_files; v_id uuid;
begin
  f := app.of_lock(p_file);
  perform app.require_teacher_of(f.subject_code);
  if f.status = 'resolved' then raise exception 'Giderilmiş dosyaya test eklenmez; gerekirse önce yeniden açın.' using errcode = 'check_violation'; end if;
  if p_date > app.today() then raise exception 'Kontrol testi tarihi ileri bir tarih olamaz.' using errcode = 'check_violation'; end if;
  insert into public.outcome_checks (outcome_file_id, check_date, question_count, correct, new_questions, note, created_by)
  values (p_file, p_date, p_questions, p_correct, p_new_questions, nullif(trim(p_note), ''), auth.uid()) returning id into v_id;
  update public.outcome_files set status = 'checking' where id = p_file;
  perform app.of_log(p_file, 'check', null, p_correct || '/' || p_questions);
  return v_id;
end;
$$;

-- Giderildi kararının koşullarını denetler; eksik varsa açıklamasını döndürür (null: koşullar tamam)
create or replace function app.of_resolve_blocker(p_file uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.settings; c public.outcome_checks; v_since timestamptz; v_open int;
begin
  select * into s from public.settings where id;
  -- Son yeniden açılmadan (yoksa dosyanın açılışından) sonraki en yeni kontrol testi
  select coalesce(max(created_at), '-infinity') into v_since from public.outcome_file_events
   where outcome_file_id = p_file and action in ('reopened', 'reopened_by_exam');
  select * into c from public.outcome_checks
   where outcome_file_id = p_file and created_at > v_since order by check_date desc, created_at desc limit 1;
  if c.id is null then return 'Önce farklı sorularla bir kontrol testi kaydedin.'; end if;
  if not c.new_questions then return 'Kontrol testi, eksikliğin tespit edildiği sorulardan farklı sorularla yapılmalı.'; end if;
  if c.question_count < s.mastery_min_questions then
    return format('Kontrol testinde en az %s soru olmalı (son testte %s).', s.mastery_min_questions, c.question_count);
  end if;
  if c.correct * 100 < s.mastery_threshold * c.question_count then
    return format('Son kontrol testinde başarı %%%s; eşik %%%s.', round(c.correct * 100.0 / c.question_count), s.mastery_threshold);
  end if;
  select count(*) into v_open from public.wrong_questions
   where outcome_file_id = p_file and status not in ('mastered', 'retained', 'dismissed');
  if v_open > 0 then return format('Bu kazanıma bağlı %s yanlış soru henüz onaylanmadı.', v_open); end if;
  return null;
end;
$$;

create or replace function public.of_resolve_blocker(p_file uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.of_lock(p_file);
  return app.of_resolve_blocker(p_file);
end;
$$;

create or replace function public.of_resolve(p_file uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.outcome_files; v_block text;
begin
  f := app.of_lock(p_file);
  perform app.require_teacher_of(f.subject_code);
  if f.status = 'resolved' then raise exception 'Dosya zaten giderildi olarak işaretli.' using errcode = 'check_violation'; end if;
  v_block := app.of_resolve_blocker(p_file);
  if v_block is not null then raise exception '%', v_block using errcode = 'check_violation'; end if;
  update public.outcome_files set status = 'resolved', resolved_at = now(), resolved_by = auth.uid() where id = p_file;
  perform app.of_log(p_file, 'resolved', null, p_note);
end;
$$;

create or replace function public.of_reopen(p_file uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.outcome_files;
begin
  f := app.of_lock(p_file);
  perform app.require_teacher_of(f.subject_code);
  if f.status <> 'resolved' then raise exception 'Yalnızca giderilmiş dosya yeniden açılabilir.' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.outcome_files where subject_code = f.subject_code and app.norm_outcome(outcome_text) = app.norm_outcome(f.outcome_text) and status <> 'resolved') then
    raise exception 'Bu kazanım için zaten açık bir dosya var.' using errcode = 'unique_violation';
  end if;
  update public.outcome_files set status = 'reopened', resolved_at = null, resolved_by = null where id = p_file;
  perform app.of_log(p_file, 'reopened', null, p_note);
end;
$$;

-- Yeni denemede aynı kazanım eşiğin altında kalırsa giderilmiş dosya kendiliğinden yeniden açılır;
-- açık dosya varsa yeni sonuç dosyanın geçmişine eklenir.
create or replace function app.trg_exam_outcome_files() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_threshold int; f public.outcome_files;
begin
  if new.success_pct is null or not new.is_consistent then return new; end if;
  select mastery_threshold into v_threshold from public.settings where id;
  if new.success_pct >= v_threshold then return new; end if;
  select * into f from public.outcome_files
   where subject_code = new.subject_code and app.norm_outcome(outcome_text) = app.norm_outcome(new.text)
   order by (status <> 'resolved') desc, updated_at desc limit 1;
  if f.id is null then return new; end if;
  if f.status = 'resolved'
     and not exists (select 1 from public.outcome_files where subject_code = f.subject_code and app.norm_outcome(outcome_text) = app.norm_outcome(f.outcome_text) and status <> 'resolved') then
    update public.outcome_files set status = 'reopened', resolved_at = null, resolved_by = null where id = f.id;
    insert into public.outcome_file_events (outcome_file_id, actor, action, note)
    values (f.id, null, 'reopened_by_exam', round(new.success_pct) || '% başarı');
  elsif f.status <> 'resolved' then
    insert into public.outcome_file_events (outcome_file_id, actor, action, note)
    values (f.id, null, 'exam_result', round(new.success_pct) || '% başarı');
  end if;
  return new;
end;
$$;
create trigger exam_outcomes_files after insert on public.exam_outcomes
  for each row execute function app.trg_exam_outcome_files();

-- ── Özel ders kayıtları ──
-- p: {id?, subject_code, lesson_date, duration_minutes, topics, family_note, wrong_question_ids[], outcome_file_ids[]}
create or replace function public.lesson_save(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := (p->>'id')::uuid; v_owner uuid; v_wq uuid; v_of uuid; v_subject text := p->>'subject_code';
begin
  perform app.require_teacher_of(v_subject);
  if (p->>'lesson_date')::date > app.today() then
    raise exception 'Ders kaydı yapılmış bir ders içindir; tarih ileri olamaz.' using errcode = 'check_violation';
  end if;
  if v_id is null then
    insert into public.lessons (teacher_id, subject_code, lesson_date, duration_minutes, topics, family_note)
    values (auth.uid(), v_subject, (p->>'lesson_date')::date, (p->>'duration_minutes')::int, trim(p->>'topics'), nullif(trim(p->>'family_note'), ''))
    returning id into v_id;
  else
    select teacher_id into v_owner from public.lessons where id = v_id for update;
    if v_owner is distinct from auth.uid() then raise exception 'Yalnızca kendi ders kaydınızı düzenleyebilirsiniz.' using errcode = '42501'; end if;
    update public.lessons set subject_code = v_subject, lesson_date = (p->>'lesson_date')::date,
           duration_minutes = (p->>'duration_minutes')::int, topics = trim(p->>'topics'), family_note = nullif(trim(p->>'family_note'), '')
     where id = v_id;
    delete from public.lesson_items where lesson_id = v_id;
  end if;
  for v_wq in select (jsonb_array_elements_text(coalesce(p->'wrong_question_ids', '[]')))::uuid loop
    if not exists (select 1 from public.wrong_questions where id = v_wq and subject_code = v_subject) then
      raise exception 'Ders kaydına yalnızca bu dersin soruları eklenebilir.' using errcode = 'check_violation';
    end if;
    insert into public.lesson_items (lesson_id, wrong_question_id) values (v_id, v_wq) on conflict do nothing;
  end loop;
  for v_of in select (jsonb_array_elements_text(coalesce(p->'outcome_file_ids', '[]')))::uuid loop
    if not exists (select 1 from public.outcome_files where id = v_of and subject_code = v_subject) then
      raise exception 'Ders kaydına yalnızca bu dersin kazanım dosyaları eklenebilir.' using errcode = 'check_violation';
    end if;
    insert into public.lesson_items (lesson_id, outcome_file_id) values (v_id, v_of) on conflict do nothing;
    if (p->>'id') is null then
      insert into public.outcome_file_events (outcome_file_id, actor, action, kind, note)
      values (v_of, auth.uid(), 'work', 'lesson', 'Özel derste çalışıldı: ' || left(trim(p->>'topics'), 200));
    end if;
    perform app.of_mark_working(v_of);
  end loop;
  return v_id;
end;
$$;

create or replace function public.lesson_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_role('teacher');
  delete from public.lessons where id = p_id and teacher_id = auth.uid();
  if not found then raise exception 'Yalnızca kendi ders kaydınızı silebilirsiniz.' using errcode = '42501'; end if;
end;
$$;

-- Aile ayarı: kazanım giderme eşiği
create or replace function public.update_mastery_settings(p_threshold int, p_min_questions int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.settings set mastery_threshold = p_threshold, mastery_min_questions = p_min_questions where id;
end;
$$;

-- ── İzinler ──
revoke all on function app.norm_outcome(text), app.can_see_outcome_file(uuid), app.can_see_lesson(uuid), app.of_lock(uuid), app.of_log(uuid, text, text, text),
  app.of_mark_working(uuid), app.of_resolve_blocker(uuid) from public;
grant execute on function app.can_see_outcome_file(uuid), app.can_see_lesson(uuid) to authenticated;

revoke all on function
  public.of_create(text, text, uuid, numeric), public.of_add_note(uuid, text, text), public.of_link_question(uuid, uuid),
  public.of_add_check(uuid, date, int, int, boolean, text), public.of_resolve_blocker(uuid), public.of_resolve(uuid, text),
  public.of_reopen(uuid, text), public.lesson_save(jsonb), public.lesson_delete(uuid), public.update_mastery_settings(int, int)
from public, anon;
grant execute on function
  public.of_create(text, text, uuid, numeric), public.of_add_note(uuid, text, text), public.of_link_question(uuid, uuid),
  public.of_add_check(uuid, date, int, int, boolean, text), public.of_resolve_blocker(uuid), public.of_resolve(uuid, text),
  public.of_reopen(uuid, text), public.lesson_save(jsonb), public.lesson_delete(uuid), public.update_mastery_settings(int, int)
to authenticated;
