-- Yanlış soru döngüsü testleri
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'ogrenci@test'),
  ('00000000-0000-0000-0000-000000000002', 'veli@test'),
  ('00000000-0000-0000-0000-000000000004', 'mat@test'),
  ('00000000-0000-0000-0000-000000000005', 'fen@test');
insert into public.profiles (id, role, display_name, username, is_admin) values
  ('00000000-0000-0000-0000-000000000001', 'student', 'Ada', 'ada', false),
  ('00000000-0000-0000-0000-000000000002', 'parent', 'Veli', 'veli', true),
  ('00000000-0000-0000-0000-000000000004', 'teacher', 'Mat', 'mat', false),
  ('00000000-0000-0000-0000-000000000005', 'teacher', 'Fen', 'fen', false);
insert into public.teacher_subjects values
  ('00000000-0000-0000-0000-000000000004', 'matematik'), ('00000000-0000-0000-0000-000000000005', 'fen');

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- Deneme yüklenince yanlış ve boş sorular otomatik oluşur
select t.as_user('00000000-0000-0000-0000-000000000002');
insert into ids select 'e1', public.create_exam(jsonb_build_object(
  'title', 'D1', 'exam_date', '2026-11-20', 'pdf_path', 'exams/' || repeat('a', 64) || '.pdf', 'pdf_sha256', repeat('a', 64),
  'entry_mode', 'manual', 'subjects', jsonb_build_array(
    jsonb_build_object('code', 'matematik', 'correct', 16, 'wrong', 2, 'wrong_questions', jsonb_build_array(3, 7), 'blank_questions', jsonb_build_array(19, 20)),
    jsonb_build_object('code', 'fen', 'correct', 19, 'wrong', 1, 'wrong_questions', jsonb_build_array(12)))));
select t.ok((select count(*) from public.wrong_questions) = 5, 'deneme yanlış ve boşları otomatik oluşturur (2+2+1)');
select t.ok((select count(*) from public.wrong_questions where kind = 'blank') = 2, 'boş sorular ayrı işaretlenir');
select t.ok((select count(*) from public.wrong_question_events where action = 'created') = 5, 'olay geçmişi tutulur');
select t.throws($$select public.wq_create_manual('fen', 'x', null, null)$$, 'veli yanlış soru ekleyemez', 'yetkiniz');
reset role;

select t.as_user('00000000-0000-0000-0000-000000000005');
select t.ok((select count(*) from public.wrong_questions) = 1, 'fen öğretmeni yalnızca fen sorularını görür');
insert into ids select 'fq', id from public.wrong_questions;
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
select t.ok((select count(*) from public.wrong_questions) = 4, 'matematik öğretmeni yalnızca matematik sorularını görür');
select t.throws(format($$select public.wq_teacher_update(%L, 'x', null, null, null, true)$$, (select v from ids where k = 'fq')),
  'başka branşın sorusu değerlendirilemez');
reset role;

-- Öğrenci: fotoğraf, sebep, soru
select t.as_user('00000000-0000-0000-0000-000000000001');
insert into ids select 'm3', id from public.wrong_questions where subject_code = 'matematik' and question_no = 3;
select t.throws(format($$select public.wq_ask_help(%L, null)$$, (select v from ids where k = 'm3')), 'fotoğrafsız soru sorulamaz', 'fotoğraf');
select t.throws(format($$select public.wq_add_photo(%L, 'question', 'baska/yol.jpg')$$, (select v from ids where k = 'm3')), 'yol denetlenir', 'yol');
select public.wq_add_photo((select v from ids where k = 'm3'), 'question', 'wq/' || (select v from ids where k = 'm3') || '/' || gen_random_uuid() || '.jpg');
select t.ok((select status from public.wrong_questions where id = (select v from ids where k = 'm3')) = 'ready', 'fotoğraf eklenince hazır');
select t.throws(format($$select public.wq_add_photo(%L, 'teacher_solution', %L)$$, (select v from ids where k = 'm3'),
  'wq/' || (select v from ids where k = 'm3') || '/' || gen_random_uuid() || '.jpg'), 'öğrenci öğretmen çözümü ekleyemez');
select public.wq_set_student_reason((select v from ids where k = 'm3'), 'calculation', 'İşlemde eksi unuttum');
select public.wq_ask_help((select v from ids where k = 'm3'), 'Son adımı anlamadım');
select t.ok((select status = 'asked' and asked_at is not null from public.wrong_questions where id = (select v from ids where k = 'm3')), 'hocaya soruldu');
select t.throws(format($$select public.wq_approve(%L)$$, (select v from ids where k = 'm3')), 'öğrenci onay veremez');
insert into ids select 'manual', public.wq_create_manual('matematik', 'Kırmızı kitap s.42 soru 5', null, null);
select t.ok((select source = 'manual' and status = 'new' from public.wrong_questions where id = (select v from ids where k = 'manual')), 'kitaptan elle soru eklenir');
select t.throws(format($$select public.wq_create_manual('matematik', null, %L, 3)$$, (select v from ids where k = 'e1')), 'aynı deneme sorusu iki kez eklenemez', 'zaten');
reset role;

-- Öğretmen: açıklar, öğrenci yeniden çözer, öğretmen geri gönderir ve sonra onaylar
select t.as_user('00000000-0000-0000-0000-000000000004');
select public.wq_add_photo((select v from ids where k = 'm3'), 'teacher_solution', 'wq/' || (select v from ids where k = 'm3') || '/' || gen_random_uuid() || '.jpg');
select public.wq_teacher_update((select v from ids where k = 'm3'), 'Parantezi açarken işaret değişir.', 'https://ornek.org/video', 'calculation', 'Üslü ifadelerde işlem', true);
select t.ok((select status = 'explained' and teacher_reason = 'calculation' from public.wrong_questions where id = (select v from ids where k = 'm3')), 'öğretmen açıklayıp yeniden çözüm istedi');
select t.throws(format($$select public.wq_teacher_update(%L, 'x', 'javascript:alert(1)', null, null, false)$$, (select v from ids where k = 'm3')), 'yalnızca http(s) bağlantı');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.wq_submit_resolve((select v from ids where k = 'm3'), 'Tekrar çözdüm');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
select t.throws(format($$select public.wq_return(%L, '')$$, (select v from ids where k = 'm3')), 'geri gönderirken not zorunlu', 'not');
select public.wq_return((select v from ids where k = 'm3'), 'Son satırı bir daha kontrol et.');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.wq_submit_resolve((select v from ids where k = 'm3'), null);
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
select public.wq_approve((select v from ids where k = 'm3'));
select t.ok((select status from public.wrong_questions where id = (select v from ids where k = 'm3')) = 'mastered', 'onaylandı');
select t.ok((select count(*) from public.wrong_question_reviews where wrong_question_id = (select v from ids where k = 'm3') and status = 'pending') = 3, '3 tekrar planlandı');
select t.ok(not exists (select 1 from public.wrong_question_reviews r join public.study_capacity c on c.weekday = extract(isodow from r.due_date) where c.is_rest_day),
  'tekrarlar dinlenme gününe düşmez');
reset role;

-- Tekrarlar: günü gelmeden yapılamaz; başarısız tekrar öğretmene döner
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.throws(format($$select public.wq_review_result(%L, true)$$,
  (select id from public.wrong_question_reviews where wrong_question_id = (select v from ids where k = 'm3') and step = 1)), 'günü gelmemiş tekrar yapılamaz', 'gelmedi');
reset role;
update public.wrong_question_reviews set due_date = app.today() where wrong_question_id = (select v from ids where k = 'm3');
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.wq_review_result((select id from public.wrong_question_reviews where wrong_question_id = (select v from ids where k = 'm3') and step = 1), true);
select public.wq_review_result((select id from public.wrong_question_reviews where wrong_question_id = (select v from ids where k = 'm3') and step = 2), false);
select t.ok((select status from public.wrong_questions where id = (select v from ids where k = 'm3')) = 'asked', 'yine zorlandıysa öğretmene döner');
select t.ok((select count(*) from public.wrong_question_reviews where wrong_question_id = (select v from ids where k = 'm3') and status = 'cancelled') = 1, 'kalan tekrar iptal');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000004');
select public.wq_approve((select v from ids where k = 'm3'));
reset role;
update public.wrong_question_reviews set due_date = app.today() where wrong_question_id = (select v from ids where k = 'm3') and status = 'pending';
select t.as_user('00000000-0000-0000-0000-000000000001');
select public.wq_review_result(id, true) from public.wrong_question_reviews where wrong_question_id = (select v from ids where k = 'm3') and status = 'pending' order by step;
select t.ok((select status from public.wrong_questions where id = (select v from ids where k = 'm3')) = 'retained', 'bütün tekrarlar bitince kalıcı');
reset role;

-- Takip dışı ve geri alma
select t.as_user('00000000-0000-0000-0000-000000000004');
select t.throws(format($$select public.wq_dismiss(%L, '')$$, (select v from ids where k = 'manual')), 'gerekçesiz takip dışı yok', 'gerekçe');
select public.wq_dismiss((select v from ids where k = 'manual'), 'Müfredat dışı soru');
select public.wq_reopen((select v from ids where k = 'manual'));
select t.ok((select status from public.wrong_questions where id = (select v from ids where k = 'manual')) = 'new', 'geri alındı');
reset role;

-- Fotoğraf deposu
select t.as_user('00000000-0000-0000-0000-000000000005');
select t.throws(format($$insert into storage.objects (bucket_id, name, owner_id) values ('question-photos', %L, auth.uid()::text)$$,
  'wq/' || (select v from ids where k = 'm3') || '/' || gen_random_uuid() || '.jpg'), 'fen öğretmeni matematik sorusuna dosya yükleyemez');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000002');
select t.throws(format($$insert into storage.objects (bucket_id, name, owner_id) values ('question-photos', %L, auth.uid()::text)$$,
  'wq/' || (select v from ids where k = 'm3') || '/' || gen_random_uuid() || '.jpg'), 'veli soru fotoğrafı yüklemez');
select t.ok((select count(*) from public.wrong_question_photos) = 2, 'veli fotoğrafları görür');
reset role;
select t.as_user('00000000-0000-0000-0000-000000000001');
insert into storage.objects (bucket_id, name, owner_id) values ('question-photos', 'wq/' || (select v from ids where k = 'm3') || '/' || gen_random_uuid() || '.jpg', auth.uid()::text);
select t.ok((select count(*) from storage.objects where bucket_id = 'question-photos') = 1, 'öğrenci soru fotoğrafı yükler');
reset role;

-- Deneme silinince öğrencinin soru çalışması kaybolmaz
select t.as_user('00000000-0000-0000-0000-000000000002');
select public.delete_exam((select v from ids where k = 'e1'));
select t.ok((select count(*) from public.wrong_questions where id = (select v from ids where k = 'm3')) = 1, 'deneme silinse de soru çalışması kalır');
reset role;

rollback;
