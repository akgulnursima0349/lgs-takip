-- Kazanım dosyaları, kontrol testleri ve ders kayıtları
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'ogrenci@test'), ('00000000-0000-0000-0000-000000000002', 'veli@test'),
  ('00000000-0000-0000-0000-000000000004', 'mat@test'), ('00000000-0000-0000-0000-000000000005', 'fen@test');
insert into public.profiles (id, role, display_name, username, is_admin) values
  ('00000000-0000-0000-0000-000000000001', 'student', 'Ada', 'ada', false), ('00000000-0000-0000-0000-000000000002', 'parent', 'Veli', 'veli', true),
  ('00000000-0000-0000-0000-000000000004', 'teacher', 'Mat', 'mat', false), ('00000000-0000-0000-0000-000000000005', 'teacher', 'Fen', 'fen', false);
insert into public.teacher_subjects values ('00000000-0000-0000-0000-000000000004', 'matematik'), ('00000000-0000-0000-0000-000000000005', 'fen');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- Hazırlık: bir deneme ve bir yanlış soru
select t.as_user('00000000-0000-0000-0000-000000000002');
insert into ids select 'e1', public.create_exam(jsonb_build_object(
  'title', 'D1', 'exam_date', '2026-11-20', 'pdf_path', 'exams/' || repeat('a', 64) || '.pdf', 'pdf_sha256', repeat('a', 64),
  'entry_mode', 'manual', 'subjects', jsonb_build_array(jsonb_build_object('code', 'matematik', 'correct', 18, 'wrong', 1, 'wrong_questions', jsonb_build_array(4)))));
reset role;
insert into ids select 'wq', id from public.wrong_questions where question_no = 4;

-- Dosya açma
select t.as_user('00000000-0000-0000-0000-000000000005');
select t.throws($$select public.of_create('matematik', 'Üslü ifadeler', null, 40)$$, 'başka branşa dosya açılamaz', 'öğretmeni');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.throws($$select public.of_create('matematik', 'Üslü ifadeler', null, 40)$$, 'öğrenci dosya açamaz');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
insert into ids select 'f1', public.of_create('matematik', 'Üslü ifadeler', (select v from ids where k = 'e1'), 40);
select t.ok(public.of_create('matematik', '  üslü İFADELER ', null, null) = (select v from ids where k = 'f1') or
            public.of_create('matematik', 'Üslü ifadeler', null, null) = (select v from ids where k = 'f1'), 'aynı kazanım için ikinci açık dosya açılmaz');
select t.ok((select count(*) from public.outcome_files) = 1, 'tek dosya');
select public.of_link_question((select v from ids where k = 'wq'), (select v from ids where k = 'f1'));
select t.ok((select status from public.outcome_files where id = (select v from ids where k = 'f1')) = 'working', 'soru bağlanınca çalışılıyor');
select public.of_add_note((select v from ids where k = 'f1'), 'homework', 'Temel düzey 20 soru verildi');

-- Giderildi koşulları
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) like '%kontrol testi%', 'test yokken giderilemez');
select public.of_add_check((select v from ids where k = 'f1'), app.today(), 4, 4, true, null);
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) like '%en az 5 soru%', 'az soruyla giderilemez');
select public.of_add_check((select v from ids where k = 'f1'), app.today(), 10, 7, true, null);
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) like '%eşik%', 'eşik altı başarıyla giderilemez');
select public.of_add_check((select v from ids where k = 'f1'), app.today(), 10, 9, false, 'Aynı sorular');
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) like '%farklı sorularla%', 'aynı sorularla yapılan test yetmez');
select public.of_add_check((select v from ids where k = 'f1'), app.today(), 10, 9, true, null);
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) like '%yanlış soru henüz onaylanmadı%', 'bağlı soru onaylanmadan giderilemez');
select t.throws(format($$select public.of_resolve(%L, null)$$, (select v from ids where k = 'f1')), 'koşullar tamamlanmadan giderildi denemez', 'onaylanmadı');
reset role;
update public.wrong_questions set status = 'resolved' where id = (select v from ids where k = 'wq');
select t.as_user('00000000-0000-0000-0000-000000000004');
select public.wq_approve((select v from ids where k = 'wq'));
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) is null, 'koşullar tamam');
select public.of_resolve((select v from ids where k = 'f1'), 'Kalıcı görünüyor');
select t.ok((select status from public.outcome_files where id = (select v from ids where k = 'f1')) = 'resolved', 'giderildi');
select t.throws(format($$select public.of_add_check(%L, current_date, 5, 5, true, null)$$, (select v from ids where k = 'f1')), 'giderilmiş dosyaya test eklenmez', 'yeniden açın');
reset role;

-- Sonraki denemede aynı kazanım düşük çıkınca kendiliğinden yeniden açılır
insert into public.exams (id, title, exam_date, pdf_path, pdf_sha256, entry_mode) values
  ('00000000-0000-0000-0000-0000000000e2', 'D2', '2026-12-01', 'exams/' || repeat('b', 64) || '.pdf', repeat('b', 64), 'parsed');
insert into public.exam_outcomes (exam_id, subject_code, row_no, text, questions, correct, wrong, success_pct)
values ('00000000-0000-0000-0000-0000000000e2', 'matematik', 1, 'Üslü İfadeler', 3, 1, 2, 33.33);
select t.ok((select status from public.outcome_files where id = (select v from ids where k = 'f1')) = 'reopened', 'yeni denemede düşük sonuç dosyayı yeniden açar');
select t.ok(exists (select 1 from public.outcome_file_events where outcome_file_id = (select v from ids where k = 'f1') and action = 'reopened_by_exam'), 'yeniden açılma geçmişte');

select t.as_user('00000000-0000-0000-0000-000000000004');
select t.ok(public.of_resolve_blocker((select v from ids where k = 'f1')) like '%kontrol testi%', 'yeniden açıldıktan sonra eski testler sayılmaz');
reset role;

-- Ders kayıtları
select t.as_user('00000000-0000-0000-0000-000000000004');
select t.throws(format($$select public.lesson_save(%L::jsonb)$$, jsonb_build_object('subject_code', 'matematik', 'lesson_date', app.today() + 1, 'duration_minutes', 60, 'topics', 'x')),
  'gelecek tarihli ders kaydı yok', 'ileri');
insert into ids select 'l1', public.lesson_save(jsonb_build_object('subject_code', 'matematik', 'lesson_date', app.today(), 'duration_minutes', 90,
  'topics', 'Üslü ifadeler tekrar', 'family_note', 'Çok istekliydi',
  'wrong_question_ids', jsonb_build_array((select v from ids where k = 'wq')), 'outcome_file_ids', jsonb_build_array((select v from ids where k = 'f1'))));
select t.ok((select count(*) from public.lesson_items where lesson_id = (select v from ids where k = 'l1')) = 2, 'derste çalışılan soru ve kazanım kaydedildi');
select t.ok((select status from public.outcome_files where id = (select v from ids where k = 'f1')) = 'working', 'ders kaydı dosyayı çalışılıyor yapar');
select t.ok(exists (select 1 from public.outcome_file_events where outcome_file_id = (select v from ids where k = 'f1') and kind = 'lesson'), 'ders, dosya geçmişine yansır');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000005');
select t.ok((select count(*) from public.lessons) = 0, 'fen öğretmeni matematik ders kaydını görmez');
select t.ok((select count(*) from public.outcome_files) = 0, 'fen öğretmeni matematik kazanım dosyasını görmez');
select t.throws(format($$select public.lesson_delete(%L)$$, (select v from ids where k = 'l1')), 'başkasının ders kaydı silinemez', 'kendi');
select t.throws(format($$select public.lesson_save(%L::jsonb)$$, jsonb_build_object('subject_code', 'fen', 'lesson_date', app.today(), 'duration_minutes', 60, 'topics', 'x',
  'wrong_question_ids', jsonb_build_array((select v from ids where k = 'wq')))), 'ders kaydına başka dersin sorusu eklenmez', 'bu dersin');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.ok((select count(*) from public.lessons) = 1 and (select count(*) from public.outcome_files) = 1, 'veli ders kaydını ve dosyayı görür');
select t.throws($$select public.update_mastery_settings(30, 5)$$, 'eşik 50 altına inemez');
select public.update_mastery_settings(85, 6);
select t.ok((select mastery_threshold = 85 and mastery_min_questions = 6 from public.settings), 'yönetici veli eşiği ayarlar');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.throws($$select public.update_mastery_settings(85, 6)$$, 'öğrenci eşiği değiştiremez');
select t.ok((select count(*) from public.lessons) = 1, 'öğrenci ders özetini görür');
reset role;

rollback;
