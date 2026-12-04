# Adım Adım

LGS'ye hazırlanan bir öğrenci için aile, özel ders öğretmenleri ve öğrencinin ortak çalışma masası.

- **Öğrenci** her gün tek ekranda bütün branşların görevlerini görür ve işaretler. Hedef lisesini, sınava kalan günü ve günün sözünü görür.
- **Öğretmenler** ödev verirken öğrencinin o haftaki toplam yükünü kaydetmeden önce görür. Ödevi dinlenme günlerini atlayarak günlere dağıtır. Diğer branşlara düzenleme talebi gönderebilir.
- **Veliler** deneme PDF'lerini yükler ve açar, haftalık yükü ve gelişimi izler, tebrik notu bırakır.
- **Yanlış sorular:** Denemedeki yanlış ve boş sorular kendiliğinden listelenir. Öğrenci soru fotoğrafı ve hata sebebi ekleyip hocasına sorar. Branş öğretmeni açıklar ve yeniden çözüm ister, sonra onaylar. Onaylanan sorular 3, 7 ve 15 gün sonra tekrar olarak öğrencinin Bugün listesine düşer.
- **Kazanım dosyaları:** Eksik bir kazanıma yapılan bütün çalışma tek dosyada toplanır: tespit edildiği deneme, bağlı yanlış sorular, özel ders kayıtları, ödev notları ve kontrol testleri. "Giderildi" kararı yalnızca öğretmendedir ve farklı sorularla yapılmış, eşiği geçen bir kontrol testi ister. Sonraki bir denemede aynı kazanım yine düşük çıkarsa dosya kendiliğinden yeniden açılır.
- **Özel ders kayıtları:** Öğretmen dersten önce hazırlık özetini görür (son deneme, bekleyen sorular, açık kazanımlar, tamamlanmamış ödevler), dersten sonra neyin çalışıldığını kaydeder.
- **Raporlar:** Deneme sonrası takip durumu, hata nedeni dağılımı, tekrarlayan eksikler, kazanım dosyalarının ilerleyişi ve son dört haftanın ödev ve ders özeti.

Platform tek bir aile ve tek bir öğrenci içindir. Kayıt sayfası yoktur; hesapları yönetici veli açar.

## Pedagojik ilkeler

Bu ilkeler arayüzün davranışını belirler; yeni bir özellik bunlarla çelişirse ilke kazanır.

| İlke | Uygulamadaki karşılığı |
| --- | --- |
| Süreç sonuçtan önce gelir | Öğrencinin ana ekranında puan ve sıralama yoktur. Öğrenci puan ve sıralamayı ancak veli açarsa görür. |
| Kıyas yok | Başka öğrenci, ortalama, rozet veya seri yoktur. Tek kıyas öğrencinin kendi önceki hâlidir. |
| Gecikme başarısızlık değildir | "Bitiremedim" bir sebep ister ve öğretmene yük bilgisi olarak gider. Kırmızı uyarı ve "geç kaldın" metni yoktur. Görevler kendiliğinden ertesi güne taşınmaz. |
| Dinlenme planın parçasıdır | Haftada en az bir dinlenme günü veri tabanında korunur. Planlamada günlük kapasitenin yalnızca %85'i dolu sayılır. |
| Yük görünürse öğretmenler dengeler | Ödev formunda haftalık yük canlı önizlenir. Kapasiteyi aşan günler için kaydır, azalt veya ertele önerileri çıkar. Aile isterse aşım kaydı tamamen engeller. |
| Öz-değerlendirme | Görev işaretlenirken "kolaydı / normaldi / zorlandım" seçilir. İsteğe bağlı haftalık not yazılır; öğretmenler bu notu görmez. |
| Özerklik | Hedef liseyi öğrenci yazar. Sayacı ve günün sözünü kendisi gizleyebilir, görevlerin sırasını kendisi belirler. |
| Dürüst ilerleme | Hedefe yaklaşım son üç denemenin ortalamasıyla gösterilir. "%87 hazırsın" gibi bir yüzde veya olasılık üretilmez. Veli açmadıkça öğrenci puan görmez. |
| Büyüyen ağaç | Gövde ve yapraklar emekle büyür (görev, öğrenilen soru, haftalık not); ağaç hiç küçülmez. Çiçekler deneme ortalaması hedefe yaklaştıkça açar ve kötü bir denemeden sonra solmaz. |
| Yanlışlar öğrenme fırsatıdır | Yanlış sorular suçlayıcı olmayan bir dille sunulur; öğrenciye hepsini birden eklemesi gerekmediği söylenir. Bir sorunun çözülmesi kazanımın öğrenildiği anlamına gelmez. |

## Teknoloji

- **Arayüz:** Next.js 16, statik dışa aktarım (`output: "export"`), React 19, TypeScript, Tailwind CSS 4. GitHub Pages veya herhangi bir statik barındırmada çalışır.
- **Veri:** Supabase (PostgreSQL, Auth, Storage, Edge Functions).
- **Güvenlik:** Tarayıcı tablolara yalnızca okuma için erişir ve satır düzeyi güvenlik (RLS) uygulanır. Bütün yazmalar, rolü ve iş kurallarını veri tabanında denetleyen fonksiyonlardan geçer. Hesap işlemleri `accounts` Edge Function'ındadır ve `service_role` anahtarı yalnızca orada kullanılır.
- **Deneme PDF'leri:** Özel depolama kovasında durur ve beş dakika geçerli imzalı bağlantıyla açılır. Okulizyon sonuç belgeleri tarayıcıda (pdf.js) otomatik okunur. Diğer biçimlerde netler elle girilir ya da yalnızca PDF kaydedilir.

## Kurulum

### 1. Supabase projesi

1. [supabase.com](https://supabase.com) üzerinde yeni bir proje açın. Bölge olarak **Central EU (Frankfurt)** önerilir.
2. **Authentication › Sign In / Providers** altında **Allow new users to sign up** seçeneğini kapatın.
3. Bilgisayarınızda bu depoyu klonlayın ve bağımlılıkları kurun:

   ```bash
   npm ci
   npx supabase login
   npx supabase link --project-ref <proje-kimliği>
   npx supabase db push
   npx supabase functions deploy accounts
   ```

4. İlk yönetici veli hesabını açın. `SUPABASE_SERVICE_ROLE_KEY` değerini **Project Settings › API Keys** altında bulabilirsiniz; bu anahtarı hiçbir yere kaydetmeyin.

   ```powershell
   $env:SUPABASE_URL="https://<proje-kimliği>.supabase.co"
   $env:SUPABASE_SERVICE_ROLE_KEY="<service_role anahtarı>"
   node scripts/ilk-yonetici.mjs anne "Ayşe Hanım"
   ```

   Ekrana yazılan geçici şifreyle giriş yapılır ve ilk girişte yeni şifre belirlenir. Diğer kişiler (öğrenci, ikinci veli, öğretmenler) uygulamada **Ayarlar › Kişiler** bölümünden eklenir.

### Güncellemeler

Yeni bir migration eklendiğinde (`supabase/migrations/`) aynı dosyayı Supabase › SQL Editor'da bir kez çalıştırın veya `npx supabase db push` kullanın.

### 2. GitHub Pages

1. Depoda **Settings › Pages › Build and deployment › Source** olarak **GitHub Actions** seçin.
2. **Settings › Secrets and variables › Actions › Variables** altına iki değişken ekleyin:
   - `SUPABASE_URL`: `https://<proje-kimliği>.supabase.co`
   - `SUPABASE_ANON_KEY`: Supabase'teki `anon` (public) anahtarı. Bu anahtar herkese açık olacak şekilde tasarlanmıştır; güvenliği RLS kuralları sağlar.
3. `main` dalına gönderilen her değişiklik test edilir ve `https://<kullanıcı>.github.io/<depo-adı>/` adresinde yayınlanır.

Ücretsiz GitHub hesabında Pages yalnızca herkese açık depolarda çalışır. Depoda gizli bilgi yoktur. Gerçek öğrenci verisi Supabase'te durur ve depoya hiçbir zaman girmez.

Vercel veya Netlify kullanmak isterseniz aynı iki değişkeni tanımlayın, `NEXT_PUBLIC_BASE_PATH` değişkenini boş bırakın ve çıktı klasörü olarak `out` seçin.

### Telefona ekleme

Site açıldıktan sonra tarayıcı menüsünden **Ana ekrana ekle** seçilirse uygulama gibi tam ekran açılır.

## Yerel geliştirme

Gereksinimler: Node.js 22+, Docker.

```bash
npm ci
npx supabase start                 # migration'lar otomatik uygulanır
npx supabase status -o env         # ANON_KEY ve SERVICE_ROLE_KEY değerleri
# .env.local: NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 ve NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... node scripts/seed-dev.mjs
npx supabase functions serve       # hesap işlemleri için
npm run dev                        # http://localhost:3000
```

Geliştirme verisindeki bütün isimler ve değerler uydurmadır. Kullanıcılar `elif`, `anne`, `baba`, `mat.hoca`, `fen.hoca`, `turkce.hoca`; şifre `Gelistirme-2026`.

## Testler

| Komut | Kapsam |
| --- | --- |
| `npm test` | Birim testleri: Okulizyon ayrıştırıcısı (sentetik PDF'ler), net ve rapor hesapları, günlere dağıtım, yük, sayaç, günün sözü, hedef yaklaşımı |
| `npm run db:test` | Migration'lar ve 120'yi aşkın yetki ve iş kuralı denetimi; geçici bir PostgreSQL 16 (UTF-8) kümesinde |
| `npm run lint`, `npm run typecheck` | ESLint ve TypeScript |

## Depo yapısı

```text
src/app/              Sayfalar (öğrenci: /ogrenci, veli ve öğretmen: /panel)
src/components/       Ortak bileşenler (görev satırı, haftalık yük, hedef yolu, denemeler)
src/lib/              Supabase istemcisi, oturum, veri erişimi
src/modules/          Saf iş mantığı ve testleri (planlama, motivasyon, deneme ayrıştırıcısı)
supabase/migrations/  Şema, RLS, iş kuralı fonksiyonları, depolama, günün sözleri
supabase/functions/   accounts: hesap açma, şifre yenileme, pasife alma
supabase/tests/       Veri tabanı yetki testleri
scripts/              İlk yönetici, geliştirme verisi, veri tabanı test betiği
```

## Kişisel veriler

Okul adı, öğrenci numarası, kimlik numarası, adres veya telefon tutulmaz. Ayrıştırıcı belgedeki öğrenci adını yalnızca "doğru kişiye mi ait?" uyarısı için okur ve saklamaz. Kullanıcılar ilk girişte bir aydınlatma metni görür ve onaylar.
