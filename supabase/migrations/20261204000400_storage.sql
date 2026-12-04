-- LGS Aile Platformu · deneme PDF'leri için özel depolama kovası
-- Herkese açık bağlantı yoktur; görüntüleme kısa ömürlü imzalı URL ile yapılır.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-pdfs', 'exam-pdfs', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- Etkin her kullanıcı okuyabilir (imzalı URL üretmek okuma izni ister)
create policy exam_pdfs_read on storage.objects for select to authenticated
  using (bucket_id = 'exam-pdfs' and app.is_active_user());

-- Etkin her kullanıcı yükleyebilir; dosya adı içeriğin SHA-256 özetidir
create policy exam_pdfs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'exam-pdfs' and app.is_active_user() and name ~ '^exams/[0-9a-f]{64}\.pdf$');

-- Yönetici veli her dosyayı, diğerleri yalnızca kendi yüklediğini ve hiçbir denemeye bağlı olmayanı silebilir
create policy exam_pdfs_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'exam-pdfs' and app.is_active_user()
    and (app.is_admin()
         or (owner_id = auth.uid()::text
             and not exists (select 1 from public.exams e where e.pdf_path = storage.objects.name)))
  );
