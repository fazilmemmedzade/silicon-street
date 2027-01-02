<p align="center">
  <img src="docs/screenshots/06-park-minigames.png" alt="Silikon Məhəlləsi — oyunun içindən görüntü" width="100%" />
</p>

<h1 align="center">Silikon Məhəlləsi (Silicon Street)</h1>

<p align="center">
  <strong>v5.2.1 · 2D quş baxışı online kompüter emalatxanası, diaqnostika laboratoriyası və canlı məhəllə biznes simulyatoru.</strong>
</p>

<p align="center">
  <a href="https://fazilmemmedzade.github.io/silicon-street/"><strong>Canlı Oyna →</strong></a>
  ·
  <a href="#esas-mexanikalar">Əsas Mexanikalar</a>
  ·
  <a href="#oyundan-goruntuler">Görüntülər</a>
  ·
  <a href="#lokal-isletme">Lokal İşlətmə</a>
</p>

---

## Oyun Haqqında

**Silikon Məhəlləsi** sıfırdan kiçik bir kompüter emalatxanası ilə başlayıb, detalları öyrənərək, təmir edərək, fərdi sistemlər yığaraq və 3 mərtəbəli filiallar açaraq məhəllənin ən güclü texnika şəbəkəsinə çevrildiyin online simulyasiya oyunudur.

Oyunda kompüterdən başı çıxmayan yeni başlayanlar üçün addım-addım öyrədici sistem, **“Kompüter Nədir?”** bələdçisi, 1–5 ulduzlu güc səviyyələri və sadədən çətinə artan müştəri sifarişləri mövcuddur.

## Əsas Mexanikalar

* **Yeni Başlayanlar üçün Addım-Addım Öyrənmə**: İlk mərhələdə mürəkkəb PC sifarişləri gəlmir; oyunçu əvvəl sadə detal alış-verişi, asan təmir və vitrin satışı ilə öyrənir. Kataloqdakı **Kompüter Nədir?** bölməsi bütün 7 detalın nə işə yaradığını sadə dildə və rəngli ikonlarla izah edir.
* **Hər Detala Özəl Diaqnostika və Təmir Stendi**:
  * **Ekran Kartı (GPU)**: 4 vinti açıb lazer çip kodu ilə saxta BIOS yazılmış kartları tut, multimetrlə ölç, stress testi et, pasta/kondensator/MOSFET/VRAM təmir et və ya pulsuz BIOS yaz.
  * **RAM, CPU, Disk (SSD / HDD), Ana Plata, PSU və Korpus**: Hər kateqoriyaya uyğun nasazlıq və təmir (kontakt təmizliyi, SPD/XMP, əyilmiş pinlər, SMART və firmware bərpası, VRM, toz filtri, fan, ön panel).
  * **Ardıcıl Təmir Axını**: Bir xarab detalı düzəldib bitirəndə stendi bağlamadan **`Növbəti`** düyməsi ilə anbardakı digər xarab detala birbaşa keçid mümkündür.
* **PC Yığım Masası (`B`)**: `60+` realistik model (`RTX 5090 32GB`, `Ryzen 9 9950X3D`, `Core Ultra 9 285K`, `128GB DDR5`, `1600W Titanium` və s.), **8 stilizə 2D detal şəkli** və bir-birinə oturan **qatlı canlı PC sxemi**. Sistem əvvəlcə anbardakı tam uyğun dəsti təklif edir (`Uyğunları Tax`), çatışmayan detallar üçün sərfəli variantları göstərir.
* **Stoksy ERP (`I`), 3 Mərtəbəli Filiallar, Təhlükəsizlik və 8 İşçi Rolu**: Filialları `1F → 2F → 3F` yüksəlt (online sinxronizasiya ilə, hesab başına max `5` filial), oğurluq riskini azaltmaq üçün **`1,400 ₼` detektor** quraşdır, vitrin rəflərini idarə et və `Kassir`, `Usta`, `Müdir`, `Vitrinçi`, `Yığımçı`, `Marketoloq`, `Mühafizəçi` və `VIP Konsultant` işə götür.
* **Genişləndirilmiş 97×58 Canlı Məhəllə və 42 Obyekt**:
  * **Məhəllə Parkı və Mini Aquapark** (mərkəzdə): Dairəvi mərmər fəvvarə, 4 rəngli oyun/kafe köşkü (`Bəxt Çarxı`, `Retro Arkada`, `Kafe & Çay`, `Hədəf Tir`), **pulsuz S-əyri su sürüşkənli Resort Mini Aquapark** və **`RTX 5090` Tədbir Stendi**.
  * **Canlı Trafik, GPS və Real Səslər**: Məhəllədə hərəkət edən avtomobillər, `9` skameyka, canlı GPS marşrut oxu (`N`), `4` fərqli avtomobil keçid səsi, siqnal və real polis sireni.
  * **Topdan Anbar və Kataloq**: Kataloq və Topdan Anbar qiymətləri bütün detallar üçün tam bərabərləşdirilib (`RTX 5090` tədbir boyunca sabit `8,500 ₼`).
  * **Arxa Küçə (20:00+) və 24/7 Polis Patrulu**: `4` gecə bazarı satıcısı və `4` açıq küçə marşrutlu polis patrulu. Gizli detal alanda pəncərə açıq ikən təqib dayanır; polis uzaqdan gəlir (`235..330px`, `84 px/s`), şübhələnmədən alışda yaxın patrula `12s` fasilə verilir və real yayınmadan sonra bütün polislərə ortaq `50s` fasilə tətbiq olunur.
* **Həftəlik Mövsüm, Liderlər Cədvəli (`L`) və Sosial Sistem**:
  * Hər bazar ertəsi (`00:00 UTC`) `500` xaldan yuxarı oyunçular pilləli şəkildə yeni mövsüm bazasına düşür (`500 / 1.5K / 7.5K / 35K / 150K / 350K`) və kəsilən xalların əvəzində kassaya pul mükafatı verilir.
  * Sadələşdirilmiş Liderlər Cədvəli (qaydalar `i` məlumat ikonunda), Supabase Realtime qlobal çat və **Dostlar / Xüsusi Çat (DM)** (`F`) içində günlər arası ayın tarixi ayırıcıları, ortaq server saatı və **Fikir Göndər** sistemi.
* **Gündəlik Dükan, Qarderobum (`M`) və `RTX 5090 Ustası` Tədbiri**:
  * **Gündəlik Dükan**: Hər `24` saatda (`00:00 UTC`) hər oyunçuya fərdi `6` endirimli (`15%–50%`) xarakter və dükan təklifi gəlir.
  * **Qarderobum (`25↔25` cüt görünüşlər)**: **Oyun Qurucusu (Kral)**, **Baş Vəzir**, `Vulkan`, `Səhra`, `Ağ Mərmər`, `Karbon F1`, özəl mükafatlar (`GitHub Töhfəçisi`, `İdeya İşığı`, `Qış Ustası`, `Özəl 4-lü OG`, `Özəl Çəhrayı OG`) və **SVG Ön/Arxa**, **Çöl/İçəri (`1F/2F/3F`)** önizləmə.
  * **2 həftəlik `RTX 5090 Ustası` Tədbiri (`16.01.2027 00:00 UTC`-dək)**: `5,000× RTX 5090` hədəfini sabit `8,500 ₼` qiymətlə tamamlayıb rəsmi NVIDIA loqolu **`RTX 5090 Ustası`** və **`RTX 5090 Qərargahı`** cütlüyünü əbədi aç.
* **Telefon və Kompüter üçün Optimallaşdırılmış İnterfeys**: `Baloo 2` + `Nunito` şriftləri, `27` rəngli oyun ikonu, **mobil menyuda 15 ikon**, mobildə saat göstəricisi və PC Yığma/ERP ekran uyğunlaşdırması, ağıllı **Ayarlar → Bildirişlər** filtri, `save_rev` köhnə açıq tab qoruması, iOS 15 WebKit uyğunluğu, statik xəritə/park keşi və `~2,200×` sürətləndirilmiş ad filtri keşi.

## Oyundan Görüntülər

| Əsas Dünya (`v5.2.1`) | Məhəllə Parkı və Mini Aquapark |
| --- | --- |
| ![Əsas Dünya](docs/screenshots/01-main-world.png) | ![Məhəllə Parkı](docs/screenshots/06-park-minigames.png) |

| Stoksy ERP (Filiallar) | Test və Təmir Stendi |
| --- | --- |
| ![Stoksy ERP](docs/screenshots/02-stoksy-erp.png) | ![Test və Təmir Stendi](docs/screenshots/18-workbench-repair.png) |

| PC Yığım Masası (`B`) | Detallar və Güc Kataloqu (`K`) |
| --- | --- |
| ![PC Yığım Masası](docs/screenshots/04-pc-builder.png) | ![Kataloq](docs/screenshots/05-parts-catalog.png) |

| Gündəlik Dükan və Qarderob (`M`) | RTX 5090 Ustası Tədbiri |
| --- | --- |
| ![Gündəlik Dükan](docs/screenshots/11-daily-shop.png) | ![RTX 5090 Tədbiri](docs/screenshots/14-rtx5090-event.png) |

| Liderlər Cədvəli (`L`) | Güncəlləmə Notları (`v5.2.1`) |
| --- | --- |
| ![Liderlər Cədvəli](docs/screenshots/09-leaderboard.png) | ![Güncəlləmə Notları](docs/screenshots/15-release-notes.png) |

| Qlobal Çat | Dostlar və Xüsusi Çat (DM) |
| --- | --- |
| ![Qlobal Çat](docs/screenshots/07-global-chat.png) | ![Dostlar](docs/screenshots/08-friends-dm.png) |

## Klaviatura İdarəetməsi

| Düymə | Fəaliyyət |
| --- | --- |
| `WASD` / Oxlar / Klik | Hərəkət |
| `E` / `Space` | Qarşılıqlı əlaqə |
| `I` / `Tab` | Stoksy ERP (filial, stok və işçilər) |
| `B` | PC Yığım Masası |
| `K` | Detallar və Güc Kataloqu |
| `M` | Gündəlik Dükan və Qarderob |
| `N` | Yol Göstər (canlı GPS naviqasiya oxu) |
| `L` | Liderlər Cədvəli və Mövsüm |
| `F` | Dostlar və Xüsusi Çat |
| `H` / `?` / `/` | Bələdçi |
| `Esc` | Pəncərəni bağla |

## Texnologiya

* **Frontend**: TypeScript (strict), Vite 6, HTML5 Canvas, Web Audio API
* **Backend**: Supabase JS v2 (Auth RPC, PostgreSQL, Realtime Presence & Chat)
* **Struktur**: `src/core/`, `src/data/`, `src/systems/`, `src/graphics/`, `src/ui/`, `src/net/`, `src/styles/`

## Lokal İşlətmə

```bash
npm install
npm run dev
npm test
npm run build
```

Online rejimi lokalda açmaq üçün `.env.example` faylından `.env` yaradıb `VITE_SUPABASE_URL` və `VITE_SUPABASE_ANON_KEY` dəyərlərini əlavə et. Baza sxemi üçün `supabase/schema.sql` faylını işə sal.

## Hüquqi Qeyd / Legal & Trademark Disclaimer

* **AZ:** **Silikon Məhəlləsi (`silicon-street`)** tamamilə ödənişsiz, reklamsız və qeyri-kommersiya məqsədli açıq-mənbə tədris/biznes simulyasiya layihəsidir. Oyunda adı çəkilən bütün şirkət, brend və məhsul adları müvafiq hüquq sahiblərinin əmtəə nişanlarıdır. Bu adların istifadəsi heç bir rəsmi tərəfdaşlıq, sponsorluq və ya təsdiq ifadə etmir. Oyundakı texniki nasazlıq, təmir və saxta çip aşkarlama mexanikaları tamamilə bədii simulyasiya ssenariləridir.
* **EN:** **Silicon Street (`silicon-street`)** is a free, ad-free, non-commercial, open-source educational and business simulation game. All company, product, and brand names mentioned are trademarks of their respective owners. No affiliation, sponsorship, or endorsement is implied. All fault, repair, and counterfeit-detection mechanics are purely fictional gameplay scenarios.
