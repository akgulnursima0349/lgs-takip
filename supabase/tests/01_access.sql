-- Yetki ve iş kuralı testleri (bütün dosya tek işlemde, sonunda geri alınır)
begin;

-- ── Sentetik kullanıcılar ──
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'ogrenci@test'),
  ('00000000-0000-0000-0000-000000000002', 'veli.yonetici@test'),
  ('00000000-0000-0000-0000-000000000003', 'veli@test'),
  ('00000000-0000-0000-0000-000000000004', 'mat@test'),
  ('00000000-0000-0000-0000-000000000005', 'fen@test'),
  ('00000000-0000-0000-0000-000000000006', 'pasif@test');
insert into public.profiles (id, role, display_name, username, is_admin, is_active) values
  ('00000000-0000-0000-0000-000000000001', 'student', 'Ada', 'ada', false, true),
  ('00000000-0000-0000-0000-000000000002', 'parent', 'Veli Bir', 'veli1', true, true),
  ('00000000-0000-0000-0000-000000000003', 'parent', 'Veli İki', 'veli2', false, true),
  ('00000000-0000-0000-0000-000000000004', 'teacher', 'Mat Hoca', 'mat', false, true),
  ('00000000-0000-0000-0000-000000000005', 'teacher', 'Fen Hoca', 'fen', false, true),
  ('00000000-0000-0000-0000-000000000006', 'teacher', 'Pasif Hoca', 'pasif', false, false);
insert into public.teacher_subjects values
  ('00000000-0000-0000-0000-000000000004', 'matematik'),
  ('00000000-0000-0000-0000-000000000005', 'fen');

-- ── Kişiler ve okuma ──
do $$ begin
  begin
    insert into public.profiles (id, role, display_name, username) values (gen_random_uuid(), 'student', 'İkinci', 'ikinci');
    raise exception 'BAŞARISIZ: ikinci öğrenci eklenebildi';
  exception when unique_violation then raise notice 'ok - platformda tek öğrenci olabilir';
  end;
end $$;

select t.as_anon();
select t.throws('select * from public.profiles', 'anon profilleri okuyamaz');
select t.throws('select * from public.exams', 'anon denemeleri okuyamaz');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000006');
select t.ok((select count(*) from public.profiles) = 0, 'pasif kullanıcı hiçbir satır görmez');
select t.ok((select count(*) from public.quotes) = 0, 'pasif kullanıcı sözleri göremez');
select t.throws($$select public.send_kudos('merhaba')$$, 'pasif öğretmen tebrik notu gönderemez');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000004');
select t.ok((select count(*) from public.profiles) = 6, 'etkin kullanıcı profilleri okur');
select t.ok((select count(*) from public.quotes) >= 60, 'en az 60 söz var');
select t.throws($$insert into public.assignments (teacher_id, subject_code, title, estimated_minutes, due_date)
                  values (auth.uid(), 'matematik', 'x', 10, current_date)$$, 'tabloya doğrudan yazma yok');
select t.throws($$update public.settings set capacity_mode = 'block'$$, 'ayarlar doğrudan değiştirilemez');
select t.throws($$delete from public.quotes$$, 'sözler doğrudan silinemez');
reset role;

-- ── Kapasite ──
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.throws($$select public.save_capacity('[]'::jsonb)$$, 'yönetici olmayan veli kapasite değiştiremez', 'yönetici');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.throws($$select public.save_capacity('[{"weekday":1,"minutes":60,"is_rest_day":false},{"weekday":2,"minutes":60,"is_rest_day":false},
  {"weekday":3,"minutes":60,"is_rest_day":false},{"weekday":4,"minutes":60,"is_rest_day":false},{"weekday":5,"minutes":60,"is_rest_day":false},
  {"weekday":6,"minutes":60,"is_rest_day":false},{"weekday":7,"minutes":60,"is_rest_day":false}]'::jsonb)$$,
  'dinlenme günü olmadan kapasite kaydedilemez', 'dinlenme');
select public.save_capacity('[{"weekday":1,"minutes":100,"is_rest_day":false},{"weekday":2,"minutes":100,"is_rest_day":false},
  {"weekday":3,"minutes":100,"is_rest_day":false},{"weekday":4,"minutes":100,"is_rest_day":false},{"weekday":5,"minutes":60,"is_rest_day":false},
  {"weekday":6,"minutes":120,"is_rest_day":false},{"weekday":7,"minutes":30,"is_rest_day":true}]'::jsonb);
select t.ok((select minutes from public.study_capacity where weekday = 7) = 0, 'dinlenme gününün dakikası sıfırlanır');
select t.ok(app.effective_capacity(t.next_monday()) = 85, 'etkin kapasite %85');
reset role;

-- ── Ödevler ──
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

select t.as_user('00000000-0000-0000-0000-000000000004');
insert into ids select 'a1', public.save_assignment(jsonb_build_object(
  'subject_code', 'matematik', 'title', 'Üslü sayılar', 'question_count', 60,
  'due_date', t.next_monday() + 4, 'priority', 'normal',
  'tasks', jsonb_build_array(
    jsonb_build_object('planned_date', t.next_monday(),     'question_count', 30, 'estimated_minutes', 60),
    jsonb_build_object('planned_date', t.next_monday() + 1, 'question_count', 30, 'estimated_minutes', 60))));
select t.ok((select estimated_minutes from public.assignments where id = (select v from ids where k = 'a1')) = 120,
            'ödev süresi görevlerin toplamından hesaplanır');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object(
  'subject_code', 'fen', 'title', 'x', 'due_date', t.next_monday() + 4,
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', t.next_monday(), 'estimated_minutes', 20)))),
  'öğretmen başka branşa ödev veremez', 'branş');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object(
  'subject_code', 'matematik', 'title', 'x', 'due_date', t.next_monday() + 7,
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', t.next_monday() + 6, 'estimated_minutes', 20)))),
  'dinlenme gününe görev planlanamaz', 'Dinlenme');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object(
  'subject_code', 'matematik', 'title', 'x', 'due_date', t.next_monday(),
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', t.next_monday() + 1, 'estimated_minutes', 20)))),
  'görev teslim tarihinden sonraya planlanamaz', 'teslim');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object(
  'subject_code', 'matematik', 'title', 'x', 'due_date', app.today() + 3,
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', app.today() - 1, 'estimated_minutes', 20)))),
  'geçmiş güne görev planlanamaz', 'Geçmiş');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000005');
select t.ok((select count(*) from public.assignments) = 1, 'fen öğretmeni matematik ödevini görür (salt okunur)');
select t.ok(app.day_load(t.next_monday()) = 60, 'günlük yük hesaplanır');
select t.throws(format($$select public.delete_assignment(%L)$$, (select v from ids where k = 'a1')),
  'başka öğretmenin ödevi silinemez', 'kendi');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object(
  'id', (select v from ids where k = 'a1'), 'subject_code', 'fen', 'title', 'ele geçir', 'due_date', t.next_monday() + 4,
  'tasks', '[]'::jsonb)), 'başka öğretmenin ödevi düzenlenemez');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000001');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object('subject_code', 'matematik')),
  'öğrenci ödev oluşturamaz', 'yetkiniz');
select public.set_task_status((select id from public.assignment_tasks where planned_date = t.next_monday()), 'done', 'hard', null);
select t.ok((select status = 'done' and difficulty = 'hard' and completed_at is not null from public.assignment_tasks
             where planned_date = t.next_monday()), 'öğrenci görevi zorluk bilgisiyle tamamlar');
select t.throws(format($$select public.set_task_status(%L, 'not_finished', null, null)$$,
  (select id from public.assignment_tasks where planned_date = t.next_monday() + 1)),
  'bitiremedim için sebep zorunlu', 'sebep');
select public.set_task_status((select id from public.assignment_tasks where planned_date = t.next_monday() + 1), 'not_finished', null, 'time');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000002');
select t.throws(format($$select public.set_task_status(%L, 'done', null, null)$$,
  (select id from public.assignment_tasks where planned_date = t.next_monday())), 'veli görev işaretleyemez', 'yetkiniz');
reset role;

-- Düzenleme: tamamlanan görev korunur, bitirilemeyen görev yeni planla değişir
select t.as_user('00000000-0000-0000-0000-000000000004');
select public.save_assignment(jsonb_build_object(
  'id', (select v from ids where k = 'a1'), 'subject_code', 'matematik', 'title', 'Üslü sayılar', 'question_count', 60,
  'due_date', t.next_monday() + 4,
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', t.next_monday() + 2, 'question_count', 30, 'estimated_minutes', 60))));
select t.ok((select count(*) from public.assignment_tasks where assignment_id = (select v from ids where k = 'a1')) = 2
            and exists (select 1 from public.assignment_tasks where planned_date = t.next_monday() and status = 'done')
            and exists (select 1 from public.assignment_tasks where planned_date = t.next_monday() + 2 and status = 'todo'),
            'düzenlemede tamamlanan görev korunur, kalan yeniden planlanır');
select public.check_assignment((select v from ids where k = 'a1'), true, 'Güzel çalışmışsın');
select t.ok((select teacher_checked_at is not null from public.assignments where id = (select v from ids where k = 'a1')), 'öğretmen kontrolü');
reset role;

-- Kapasite engel modu
select t.as_user('00000000-0000-0000-0000-000000000002');
select public.update_settings('2027-06-13', '2026-09-08', false, 'block');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000005');
select t.throws(format($$select public.save_assignment(%L::jsonb)$$, jsonb_build_object(
  'subject_code', 'fen', 'title', 'Çok uzun', 'due_date', t.next_monday() + 4,
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', t.next_monday() + 2, 'estimated_minutes', 40)))),
  'engel modunda kapasite aşılamaz (60 + 40 > 85)', 'Kapasite');
insert into ids select 'f1', public.save_assignment(jsonb_build_object(
  'subject_code', 'fen', 'title', 'Kısa', 'due_date', t.next_monday() + 4,
  'tasks', jsonb_build_array(jsonb_build_object('planned_date', t.next_monday() + 2, 'estimated_minutes', 25))));
select t.ok((select v from ids where k = 'f1') is not null, 'kapasite içinde kalan ödev kaydedilir');
reset role;

-- Dinlenme günü yapılmak istenen günde görev varsa kapasite değişmez
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.throws($$select public.save_capacity('[{"weekday":1,"minutes":100,"is_rest_day":false},{"weekday":2,"minutes":100,"is_rest_day":false},
  {"weekday":3,"minutes":0,"is_rest_day":true},{"weekday":4,"minutes":100,"is_rest_day":false},{"weekday":5,"minutes":60,"is_rest_day":false},
  {"weekday":6,"minutes":120,"is_rest_day":false},{"weekday":7,"minutes":0,"is_rest_day":true}]'::jsonb)$$,
  'planlı görevi olan gün dinlenme günü yapılamaz', 'planlanmış');
reset role;

-- ── Koordinasyon talepleri ──
select t.as_user('00000000-0000-0000-0000-000000000005');
insert into ids select 'r1', public.create_request((select v from ids where k = 'a1'), 'postpone', 'Bu hafta fen yazılısı var, teslimi ertelesek?');
select t.throws(format($$select public.respond_request(%L, 'accepted', null)$$, (select v from ids where k = 'r1')),
  'talebi yalnızca ödev sahibi yanıtlar', 'sahibi');
select t.throws(format($$select public.create_request(%L, 'reduce', 'x')$$, (select v from ids where k = 'f1')),
  'kendi ödevine talep açılamaz', 'Kendi');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
select public.respond_request((select v from ids where k = 'r1'), 'accepted', 'Tamam, cumaya kadar uzattım.');
select t.ok((select status from public.coordination_requests where id = (select v from ids where k = 'r1')) = 'accepted', 'ödev sahibi talebi kabul eder');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.throws(format($$select public.create_request(%L, 'reduce', 'x')$$, (select v from ids where k = 'a1')), 'öğrenci talep açamaz');
reset role;

-- ── Denemeler ──
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.throws(format($$select public.create_exam(%L::jsonb)$$, jsonb_build_object(
  'title', 'D1', 'exam_date', '2026-11-20', 'pdf_path', 'exams/abc.pdf', 'pdf_sha256', repeat('a', 64), 'entry_mode', 'pdf_only')),
  'PDF yolu özetle uyuşmalı', 'özet');
insert into ids select 'e1', public.create_exam(jsonb_build_object(
  'title', 'Deneme 1', 'exam_date', '2026-11-20', 'pdf_path', 'exams/' || repeat('a', 64) || '.pdf', 'pdf_sha256', repeat('a', 64),
  'entry_mode', 'manual', 'subjects', jsonb_build_array(
    jsonb_build_object('code', 'matematik', 'correct', 14, 'wrong', 3),
    jsonb_build_object('code', 'turkce', 'correct', 18, 'wrong', 0))));
select t.ok((select net = 13.00 and blank = 3 and questions = 20 from public.exam_subject_results
             where exam_id = (select v from ids where k = 'e1') and subject_code = 'matematik'),
            'net ve boş sunucuda hesaplanır (14 − 3/3 = 13)');
select t.throws(format($$select public.create_exam(%L::jsonb)$$, jsonb_build_object(
  'title', 'Kopya', 'exam_date', '2026-11-20', 'pdf_path', 'exams/' || repeat('a', 64) || '.pdf', 'pdf_sha256', repeat('a', 64), 'entry_mode', 'pdf_only')),
  'aynı PDF ikinci kez yüklenemez', 'daha önce');
select t.throws(format($$select public.create_exam(%L::jsonb)$$, jsonb_build_object(
  'title', 'Hatalı', 'exam_date', '2026-11-20', 'pdf_path', 'exams/' || repeat('b', 64) || '.pdf', 'pdf_sha256', repeat('b', 64),
  'entry_mode', 'manual', 'subjects', jsonb_build_array(jsonb_build_object('code', 'inkilap', 'correct', 8, 'wrong', 5)))),
  'doğru + yanlış soru sayısını aşamaz', 'aşamaz');
select t.throws(format($$select public.create_exam(%L::jsonb)$$, jsonb_build_object(
  'title', 'Eksik', 'exam_date', '2026-11-20', 'pdf_path', 'exams/' || repeat('c', 64) || '.pdf', 'pdf_sha256', repeat('c', 64),
  'entry_mode', 'parsed', 'subjects', '[]'::jsonb)), 'okunan denemede altı ders zorunlu', 'altı');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000004');
select t.ok((select count(*) from public.exams) = 1, 'öğretmen denemeyi görür');
select t.throws(format($$select public.delete_exam(%L)$$, (select v from ids where k = 'e1')),
  'yükleyen olmayan öğretmen denemeyi silemez', 'yükleyen');
select t.throws(format($$select public.update_exam(%L, 'x', null, '2026-11-21')$$, (select v from ids where k = 'e1')),
  'yükleyen olmayan öğretmen denemeyi düzenleyemez');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok(public.delete_exam((select v from ids where k = 'e1')) = 'exams/' || repeat('a', 64) || '.pdf', 'yönetici veli siler, PDF yolu döner');
select t.ok((select count(*) from public.exam_subject_results) = 0, 'ders sonuçları birlikte silinir');
reset role;

-- ── Depolama ──
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.throws($$insert into storage.objects (bucket_id, name, owner_id) values ('exam-pdfs', 'baska/dosya.pdf', auth.uid()::text)$$,
  'özet dışı dosya adı yüklenemez');
insert into storage.objects (bucket_id, name, owner_id) values ('exam-pdfs', 'exams/' || repeat('d', 64) || '.pdf', auth.uid()::text);
select t.ok((select count(*) from storage.objects) = 1, 'veli PDF yükler ve görür');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000006');
select t.ok((select count(*) from storage.objects) = 0, 'pasif kullanıcı PDF göremez');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000005');
delete from storage.objects where name = 'exams/' || repeat('d', 64) || '.pdf';
select t.ok((select count(*) from storage.objects) = 1, 'başkasının PDF dosyası silinemez');
reset role;

-- ── Hedef liseler ──
select t.as_user('00000000-0000-0000-0000-000000000004');
select t.throws($$select public.save_target_school(null, 'X Lisesi', true, 450, 2, null)$$, 'öğretmen hedef lise yazamaz', 'yetkiniz');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.save_target_school(null, 'Birinci Fen Lisesi', true, 470.5, 1.2, null);
select public.save_target_school(null, 'İkinci Anadolu Lisesi', false, 440, 4, null);
select public.save_target_school(null, 'Üçüncü Lise', true, 420, 8, null);
select t.ok((select count(*) from public.target_schools where is_primary) = 1
            and (select name from public.target_schools where is_primary) = 'Üçüncü Lise', 'tek ana hedef; yeni ana hedef eskisini değiştirir');
select t.throws($$select public.save_target_school(null, 'Dördüncü', false, null, null, null)$$, 'en fazla üç hedef', 'üç');
reset role;

-- ── Yansıtma ve tebrik ──
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.save_reflection(t.next_monday() - 7, 'Matematikte üslü sayıları çözdüm', 'Daha erken başlayacağım', false);
select t.throws($$select public.send_kudos('kendime aferin')$$, 'öğrenci tebrik notu gönderemez');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.ok((select count(*) from public.weekly_reflections) = 0, 'paylaşılmayan yansıtmayı veli göremez');
select public.send_kudos('Bu hafta çok emek verdin, gurur duyuyoruz!');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
select t.ok((select count(*) from public.weekly_reflections) = 0, 'öğretmen yansıtmayı göremez');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.save_reflection(t.next_monday() - 7, 'Matematikte üslü sayıları çözdüm', 'Daha erken başlayacağım', true);
select public.mark_kudos_seen();
select t.ok((select count(*) from public.kudos where seen_at is null) = 0, 'öğrenci tebrik notlarını görüldü yapar');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.ok((select count(*) from public.weekly_reflections) = 1, 'paylaşılan yansıtmayı veli görür');
reset role;

-- ── Öğrenci tercihleri ve ayarlar ──
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.update_student_prefs(false, true);
select t.ok((select not show_countdown from public.settings), 'öğrenci sayacı gizleyebilir');
select t.throws($$select public.update_settings('2027-06-13', '2026-09-08', true, 'warn')$$, 'öğrenci aile ayarlarını değiştiremez');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.throws($$select public.update_student_prefs(true, true)$$, 'veli öğrencinin görünüm tercihini değiştiremez');
select public.save_quote(null, 'Yeni bir söz.', null, 'general', true);
reset role;
select t.as_user('00000000-0000-0000-0000-000000000003');
select t.throws($$select public.save_quote(null, 'x', null, 'general', true)$$, 'yönetici olmayan veli söz ekleyemez');
reset role;

rollback;
