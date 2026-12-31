<p align="center">
  <img src="docs/screenshots/06-park-minigames.png" alt="Silikon Məhəlləsi — oyunun içindən görüntü" width="100%" />
</p>

<h1 align="center">Silikon Məhəlləsi (Silicon Street)</h1>

<p align="center">
  <strong>v5.0.1 · 2D quş baxışı online kompüter emalatxanası, diaqnostika laboratoriyası və canlı məhəllə biznes simulyatoru.</strong>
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

* **Yeni Başlayanlar üçün Addım-Addım Öyrənmə**: İlk mərhələdə mürəkkəb PC sifarişləri gəlmir — oyunçu əvvəl sadə detal alış-verişi, asan təmir və vitrin satışı ilə öyrənir. Kataloqdakı **Kompüter Nədir?** bölməsi bütün 7 detalın nə işə yaradığını sadə dildə və rəngli ikonlarla izah edir.
* **Hər Detala Özəl Diaqnostika və Təmir Stendi**:
  * **Ekran Kartı (GPU)**: 4 vinti açıb lazer çip kodu ilə saxta BIOS yazılmış kartları tut, multimetrlə ölç, stress testi et, pasta/kondensator/MOSFET/VRAM təmir et və ya pulsuz BIOS yaz.
  * **RAM**: Qızılı kontaktların oksidləşməsi, SPD / XMP profili və yaddaş çipi testi (**MemTest86**).
  * **CPU**: Əyilmiş pinlərin düzəldilməsi, termopasta və mikrokod yoxlanışı.
  * **Disk (SSD / HDD)**: SMART sağlamlığı, zədəli sektorlar və firmware bərpası.
  * **Ana Plata, Qida Bloku (PSU) və Korpus**: VRM/kondensator, 12V/5V/3.3V sabitlik, toz filtri, fan və ön panel düyməsi diaqnostikası.
* **PC Yığım Masası (`B`)**: `60+` realistik model (`RTX 5090 32GB`, `Ryzen 9 9950X3D`, `Core Ultra 9 285K`, `128GB DDR5`, `1600W Titanium` və s.), **8 stilizə 2D detal şəkli** və bir-birinə oturan **qatlı canlı PC sxemi**. Soket, `DDR4/DDR5`, korpus ölçüsü, PSU gücü və soyutma uyğunluğu canlı yoxlanılır.
* **Stoksy ERP (`I`), 3 Mərtəbəli Filiallar və 8 İşçi Rolu**: Filialları `1F → 2F → 3F` yüksəlt (online sinxronizasiya ilə), vitrin rəflərini idarə et və `Kassir`, `Usta`, `Müdir`, `Vitrinçi`, `Yığımçı`, `Marketoloq`, `Mühafizəçi` və `VIP Konsultant` işə götür.
* **Genişləndirilmiş 97×58 Məhəllə və 42 Obyekt**:
  * **Məhəllə Parkı və Mini Aquapark** (mərkəzdə): Dairəvi mərmər fəvvarə, 4 rəngli oyun/kafe köşkü (`Bəxt Çarxı`, `Retro Arkada`, `Kafe & Çay`, `Hədəf Tir`) və **pulsuz S-əyri su sürüşkənli Resort Mini Aquapark**.
  * **Topdan Anbar**: Termopasta, kondensator, MOSFET və təzə detallar.
  * **Arxa Küçə (20:00 sonrası)**: 4 gecə bazarı satıcısı və dinamik polis reydi riski.
* **Canlı Sosial Sistem**: Supabase Realtime üzərindən real oyunçular, qlobal çat, **Dostlar və Xüsusi Çat (DM)** (`F`), **Liderlər Cədvəli** (`L`), ortaq server saatı və **Fikir Göndər** sistemi.
* **Dizayn Mağazası (`M`) və 25↔25 Cüt Skinlər**: `45,000` – `1,800,000 ₼` dəyərli `Vulkan`, `Səhra`, `Ağ Mərmər`, `Karbon F1` dəstləri, yenilənmiş **Oyun Qurucusu (Kral)** və **Baş Vəzir** qrafikası, özəl mükafatlar (`GitHub Töhfəçisi`, `İdeya İşığı`, `Qış Ustası`, **`Özəl 4-lü OG`**, **`Özəl Çəhrayı OG`**) və **SVG Ön/Arxa**, **Çöl/İçəri (`1F/2F/3F`)** kataloq önizləməsi.
* **Telefon və Kompüter üçün Optimallaşdırılmış İnterfeys**: `Baloo 2` + `Nunito` şriftləri, `27` rəngli oyun ikonu, **mobil menyuda 15 ikon**, ağıllı **Ayarlar → Bildirişlər** filtri, iOS 15 WebKit uyğunluğu, statik xəritə/park keşi, işıq sprite-ları və `~2,200×` sürətləndirilmiş ad filtri keşi.

## Oyundan Görüntülər

| Əsas Dünya | Stoksy ERP (Filiallar) |
| --- | --- |
| ![Əsas Dünya](docs/screenshots/01-main-world.png) | ![Stoksy ERP](docs/screenshots/02-stoksy-erp.png) |

| PC Yığım Masası (`B`) | Detallar və Güc Kataloqu (`K`) |
| --- | --- |
| ![PC Yığım Masası](docs/screenshots/04-pc-builder.png) | ![Kataloq](docs/screenshots/05-parts-catalog.png) |

| Məhəllə Parkı | Liderlər Cədvəli (`L`) |
| --- | --- |
| ![Məhəllə Parkı](docs/screenshots/06-park-minigames.png) | ![Liderlər Cədvəli](docs/screenshots/09-leaderboard.png) |

| Qlobal Çat | Dostlar və Xüsusi Çat (DM) |
| --- | --- |
| ![Qlobal Çat](docs/screenshots/07-global-chat.png) | ![Dostlar](docs/screenshots/08-friends-dm.png) |

| Dəyərli Xarakter Skinləri | Eksklüziv Dükan Dizaynları |
| --- | --- |
| ![Xarakter Skinləri](docs/screenshots/11-skins-valuable-characters.png) | ![Dükan Dizaynları](docs/screenshots/14-skins-exclusive-shops.png) |

## Klaviatura İdarəetməsi

| Düymə | Fəaliyyət |
| --- | --- |
| `WASD` / Oxlar / Klik | Hərəkət |
| `E` / `Space` | Qarşılıqlı əlaqə |
| `I` / `Tab` | Stoksy ERP (filial, stok və işçilər) |
| `B` | PC Yığım Masası |
| `K` | Detallar və Güc Kataloqu |
| `M` | Dizayn Mağazası |
| `N` | Yol Göstər (naviqasiya oxu) |
| `L` | Liderlər Cədvəli |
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
