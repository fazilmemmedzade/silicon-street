export const GAME_VERSION = '5.2.1';

export interface ReleaseGiftItem {
  specId: string;
  qty: number;
  label: string;
}

export interface ReleaseNoteConfig {
  version: string;
  title: string;
  giftSpecId: string | null;
  giftQty: number;
  giftLabel: string;
  gifts?: readonly ReleaseGiftItem[];
  contributors?: readonly string[];
  highlights: readonly string[];
}

export const RELEASE_3_0_0: ReleaseNoteConfig = {
  version: '3.0.0',
  title: 'Əvvəlki Güncəlləmə',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade', 'xv3gasx'],
  highlights: [
    'Xüsusi çatda (DM) yeni mesaj gələndə yazılan mətn və fokus artıq silinmir',
    'Bütün pəncərələrdə qaranlıq (dark) scrollbar stili qorunur',
    'Giriş ekranı və Kataloqa qeyri-kommersiya və əmtəə nişanı qeydi əlavə olundu',
    'Söyüş və uyğunsuz söz filtri genişləndirildi, ad və mesajlarda avtomatik sansürlənir',
    'Bu güncəlləmədəki töhfələrinə görə vegax-a təşəkkürlər!',
  ],
};

export const RELEASE_4_0_0: ReleaseNoteConfig = {
  version: '4.0.0',
  title: 'Böyük Güncəlləmə',
  giftSpecId: 'gpu-rtx-5080',
  giftQty: 3,
  giftLabel: 'v4.0.0 Fləqman Dəsti (Ryzen 9 9950X3D + RTX 5080 + X870E)',
  gifts: [
    { specId: 'cpu-r9-9950x3d', qty: 1, label: 'AMD Ryzen 9 9950X3D' },
    { specId: 'gpu-rtx-5080', qty: 1, label: 'RTX 5080 16GB' },
    { specId: 'mb-x870e-apex', qty: 1, label: 'X870E Crosshair Extreme' },
  ],
  contributors: ['fazilmemmedzade', 'xv3gasx'],
  highlights: [
    '3 mərtəbəli dükan yüksəltmələri (1F / 2F / 3F), gəzilə bilən pilləkən və çöldən 2F/3F bina görünüşü',
    '8 işçi rolu (çoxlu 2×/3× heyət, yeni Marketoloq, Mühafizəçi və VIP Konsultant) və 3F filial şərti',
    'Realistik Bakı AZN detal qiymətləri (RTX 5090: 8,500 ₼), 45K–1.8M ₼ lüks skinlər və 1.20×–1.38× PC satış balansı',
    'İnflyasiya tarazlaması: alıcılıq gücü və liderlik sırası qorunaraq kassalar pilləli yeniləndi (0–10K: 1:1, 10K–100K: ÷2, 100K–1M: ÷3, 1M+: ÷10)',
    'Pulsuz v4.0.0 Fləqman Hədiyyə Dəsti: 1× Ryzen 9 9950X3D + 1× RTX 5080 16GB + 1× X870E Crosshair Extreme',
    '3 mərtəbəli dükan, 8 işçi rolu və iqtisadi balans töhfələrinə görə vegax-a təşəkkürlər!',
  ],
};

export const RELEASE_4_1_0: ReleaseNoteConfig = {
  version: '4.1.0',
  title: 'Filial Limiti və İdarəetmə Güncəlləməsi',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade', 'davudd43'],
  highlights: [
    'Hesab başına maksimum filial limiti 7-dən 5-ə endirildi; əvvəl 7 filialı olan oyunçuların ən zəif axınlı 2 filialı alınaraq real xərci (3F + heyət + 6/7-ci filial depoziti) kassaya kompensasiya edildi',
    'Azərbaycan klaviaturası (W/Ü) dəstəyi, maneələrdən keçən ağıllı yol tapma (BFS) və pəncərə dəyişəndə avtomatik dayanma əlavə olundu',
    'Mobil ekran və toxunuşlu idarəetmə optimizasiyaları tətbiq edildi',
    'İdarəetmə və mobil düzəlişlərə görə @davudd43-ə təşəkkürlər!',
  ],
};

export const RELEASE_5_0_0: ReleaseNoteConfig = {
  version: '5.0.0',
  title: 'Böyük Dizayn, Park və Aquapark Güncəlləməsi',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade'],
  highlights: [
    'Tam yenilənmiş parlaq və yuvarlaq künclü oyun interfeysi, Baloo 2 + Nunito şriftləri, 27 yeni oyun ikonu və Ayarlar → Bildirişlər açarı',
    '8 stilizə 2D detal şəkli, qatlı canlı PC Yığma sxemi, detala özəl 10 yeni nasazlıq/təmir stendi və Kompüter Nədir? bələdçisi (1–5 ulduz güc səviyyələri)',
    'Böyüdülmüş 97×58 xəritə, 42 obyekt (#33–#42), 3-lü zona yer dəyişmə (Topdan Anbar, Arxa Küçə, Park) və 3F mərtəbələrin online sinxronizasiyası',
    'Yenidən dizayn olunmuş Məhəllə Parkı: dairəvi mərmər fəvvarə, bir araya yığılmış 4 rəngli oyun/kafe köşkü və pulsuz S-əyri su sürüşkənli Mini Aquapark (ideya üçün @Buşra-ya təşəkkürlər!)',
    '25 dükan ↔ 25 xarakter tam cüt-cüt görünüşlər, yenilənmiş Oyun Qurucusu (Kral) və Baş Vəzir qrafikası, SVG Ön/Arxa və Çöl/İçəri (1F/2F/3F) kataloq önizləməsi',
    'iOS 15 WebKit giriş, iPhone klaviatura/autofill, test stendi çip etiketi və anbardar/yığımçı qoruması düzəlişləri',
  ],
};

export const RELEASE_5_0_1: ReleaseNoteConfig = {
  version: '5.0.1',
  title: 'Performans, Mobil Menyu İkonları və Bildiriş Düzəlişi',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade'],
  highlights: [
    'Həm kompüter, həm də telefon üçün böyük optimizasiya: ad filtri keşi (~2,200× daha sürətli), statik xəritə və park keşi, işıq sprite-ları, ekran xarici obyektlərin atlanması, shadowBlur və backdrop-filter blur ləğvi',
    'Mobil menyudakı bütün 15 düyməyə rəngli oyun ikonları əlavə edildi və menyunun yerləşməsi səliqəyə salındı',
    'Bildirişlər bağlı olanda yalnız arxa fon mesajları (satış, təmir, avtomatik işlər) gizlədilir; müştərinin az qiymətə etirazı və bütün vacib xəbərdarlıqlar həmişə görünür',
    'Köhnə iOS 15 brauzerlərində xəta verə bilən roundRect çağırışı düzəldildi',
  ],
};

export const RELEASE_5_1_0: ReleaseNoteConfig = {
  version: '5.1.0',
  title: 'Canlı Məhəllə, Real Səslər, Polis Patrul və Mobil Saat',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade', 'xv3gasx'],
  highlights: [
    'Canlı GPS marşrut xətti, məhəllə trafiki, yeni ağac/skameykalar (3 → 9) və təhlükəsizlik detektoru (1,400 ₼, oğurluq riskini azaldır)',
    'Real səs effektləri: avtomobil keçidi (4 fərqli qazlanma səsi), siqnal və real polis sireni; daimi külək və təkrarlanan küy səsləri silindi',
    'Yenilənmiş 24/7 polis patrulu: 4-cü polis (Polis · Rəşad), divarda ilişmə düzəlişi, aktiv təqib və real yayınmadan sonra bütün polislərə ortaq 50 saniyə fasilə',
    'Telefon ekranlarında yuxarı paneldə saat göstəricisi yenidən görünən edildi (360px ekranlarda da tək sətirdə sığır)',
    'Bu güncəlləmədəki məhəllə, GPS və polis/təhlükəsizlik töhfələrinə görə vegax-a (@xv3gasx) təşəkkürlər!',
  ],
};

export const RELEASE_5_1_1: ReleaseNoteConfig = {
  version: '5.1.1',
  title: 'SSD Firmware və PC Yığma Düzəlişləri',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade'],
  highlights: [
    'SSD/disk nasazlıqları düzəldildi: Gecə Hurdası artıq diskə BIOS xətası vermir, əldəki köhnə detallar avtomatik Kontroller Firmware xətasına çevrilib pulsuz Firmware Yaz ilə təmir olunur',
    'PC Yığma masasında hədiyyə RTX 5090 artıq özbaşına seçilib başlanğıc korpus və bloku sıradan çıxarmır; sistem əvvəlcə anbardakı tam uyğun dəsti təklif edir',
    'Çatışmayan detallar üçün ən bahalı fləqman əvəzinə uyğun və sərfəli variantlar göstərilir; pul çatmayanda nə qədər çatmadığı aydın yazılır',
    'PC Yığma masası sadələşdirildi: Uyğunları Tax düyməsi, Tax/Seç aydınlığı və boş masada (0/7) yanlış maya göstərişinin ləğvi',
  ],
};

export const RELEASE_5_2_0: ReleaseNoteConfig = {
  version: '5.2.0',
  title: 'Həftəlik Mövsüm, Gündəlik Dükan və RTX 5090 Tədbiri',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade'],
  highlights: [
    'Həftəlik Mövsüm Sistemi: hər bazar ertəsi (00:00 UTC) 500 xaldan yuxarı oyunçular pilləli şəkildə yeni mövsüm bazasına düşür və kəsilən xalların əvəzində kassaya pul mükafatı verilir',
    'Liderlər Cədvəli sadələşdirildi: xal və mövsüm qaydaları kiçik məlumat ikonuna (i) köçürüldü',
    'Brawl Stars tərzi Gündəlik Dükan və Qarderobum: tam kataloq yığışdırıldı, bütün skin qiymətləri yeniləndi, hər 24 saatda hər oyunçuya fərdi 6 endirimli (15%–50%) təklif gəlir',
    '2 həftəlik RTX 5090 Ustası Tədbiri: 5,000× RTX 5090 hədəfini sabit 8,500 ₼ qiymətlə tamamlayıb NVIDIA loqolu 5090 xarakter və filial cütlüyünü əbədi aç (tədbir boyunca RTX 5090 qiyməti sabitdir)',
    'Kataloq və Topdan Anbar qiymətləri bütün detallar üçün tam bərabərləşdirildi; mobildə PC Yığma ekranının eni və sağa-sola sürüşmə xətası düzəldildi',
    'Xüsusi (DM) və Qlobal çatda günlər arası ayın tarixi ayırıcıları əlavə olundu',
  ],
};

export const LATEST_RELEASE: ReleaseNoteConfig = {
  version: GAME_VERSION,
  title: 'Polis Patrul, Gizli Alış və Test Stendi Düzəlişləri',
  giftSpecId: null,
  giftQty: 0,
  giftLabel: '',
  contributors: ['fazilmemmedzade'],
  highlights: [
    'Polis · Rəşad (police-4) marşrut xətası düzəldildi: divarın qabağında ilişib qalma problemi aradan qaldırıldı, yol tam açıq səki küçələrinə köçürüldü',
    'Gizli detal alışı və polis təqibi balanslaşdırıldı: pəncərə açıq ikən polis təqibi və yoxlaması dayanır, xəbərdarlıqdan sonra polis daha uzaqdan (235..330px) və daha yavaş (84 px/s) gəlir',
    'Polis şübhələnmədən gizli detal aldıqda yaxın patrula 12 saniyə fasilə verilir ki, çıxan kimi qapıda yaxalanmayasan',
    'Test və Təmir Stendində bir xarab detalı düzəldəndə stendi bağlamadan Növbəti düyməsi ilə digər xarab detala birbaşa keçid əlavə olundu (təklif üçün @Emraslanovvv..5 təşəkkürlər!)',
  ],
};

export const RELEASE_HISTORY: readonly ReleaseNoteConfig[] = [
  LATEST_RELEASE,
  RELEASE_5_2_0,
  RELEASE_5_1_1,
  RELEASE_5_1_0,
  RELEASE_5_0_1,
  RELEASE_5_0_0,
  RELEASE_4_1_0,
  RELEASE_4_0_0,
  RELEASE_3_0_0,
];
