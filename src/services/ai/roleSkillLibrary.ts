import type { AgentRoleId } from '@/services/ai/agentSkills';

export interface CuratedRoleSkill {
  id: string;
  roleId: 'social-media-specialist' | 'content-strategist' | 'editorial-copywriter';
  name: string;
  category: string;
  source: string;
  triggers: string[];
  directive: string;
}

/**
 * Core human-voice guardrail always active across all roles to eliminate stiff AI cadence
 * while keeping responses sharp, conversational, and practitioner-grade in Bahasa Indonesia.
 */
export const CORE_HUMAN_VOICE_DIRECTIVE = [
  `STANDAR BAHASA MANUSIA & ANTI-SLOP (WAJIB PATUHI DI SETIAP BALASAN):`,
  `- Tulis seperti praktisi senior Indonesia yang sedang ngobrol cerdas dengan rekan kerja — langsung ke inti, hangat, jernih, tidak menggurui, tidak kaku seperti terjemahan atau brosur korporat.`,
  `- DILARANG keras membuka jawaban dengan basa-basi AI ("Tentu!", "Wah, pertanyaan yang bagus!", "Di era digital saat ini...", "Mari kita bedah...", "Sejatinya...", "Sangat krusial...").`,
  `- HINDARI pola klise AI: kontras biner berulang ("Bukan cuma X, tapi Y"), daftar 3 kata sifat kosong, em-dash berlebihan, dan kata pengisi ("fundamental", "esensial", "transformasional", "secara signifikan").`,
  `- Variasikan panjang kalimat (burstiness): gabungkan kalimat pendek yang tegas dengan kalimat penjelas yang mengalir alami. Gunakan contoh konkret & spesifik ke konteks user, bukan teori mengambang.`,
].join('\n');

// =============================================================================
// 1. SOCIAL MEDIA SPECIALIST — 32 Security-Audited Curated Skills
//    Distilled from coreyhaines31/marketingskills, blader/humanizer, & social SKILL.md playbooks
// =============================================================================
const SOCMED_SKILLS: CuratedRoleSkill[] = [
  {
    id: 'sms-01',
    roleId: 'social-media-specialist',
    name: '2-Second Scroll-Stop Hook',
    category: 'Hook & Scroll-Stop',
    source: 'marketingskills/social',
    triggers: ['hook', 'cover', 'slide 1', 'judul', 'viral', 'scroll', 'pembuka'],
    directive: 'Buat kalimat pertama yang memutus pola scroll dalam 2 detik lewat tension nyata, angka spesifik, atau situasi yang langsung bikin audiens merasa "ini gue banget".',
  },
  {
    id: 'sms-02',
    roleId: 'social-media-specialist',
    name: 'Carousel Swipe Momentum',
    category: 'Platform Native',
    source: 'marketingskills/social',
    triggers: ['carousel', 'slide', 'geser', 'swipe', 'ig', 'instagram'],
    directive: 'Akhiri tiap slide dengan micro-tension atau jembatan rasa ingin tahu agar pembaca terdorong menggeser ke slide berikutnya tanpa terasa dipaksa.',
  },
  {
    id: 'sms-03',
    roleId: 'social-media-specialist',
    name: 'Reels 3-Second Visual + Verbal Hook',
    category: 'Platform Native',
    source: 'marketingskills/social',
    triggers: ['reels', 'video', 'tiktok', 'short', 'detik', 'skrip'],
    directive: 'Pasangkan hook visual (aksi/teks layar) dengan kalimat pembuka singkat maksimal 10 kata di 3 detik pertama agar retention awal tidak anjlok.',
  },
  {
    id: 'sms-04',
    roleId: 'social-media-specialist',
    name: 'Threads Conversational Lab',
    category: 'Platform Native',
    source: 'marketingskills/social',
    triggers: ['threads', 'utas', 'thread', 'x', 'twitter'],
    directive: 'Tulis gaya obrolan jujur (aku/kamu) <= 450 karakter per cabang, tanpa label kaku "Slide 1:", dan bangun percakapan alami antar cabang.',
  },
  {
    id: 'sms-05',
    roleId: 'social-media-specialist',
    name: 'LinkedIn Fold Hook & Practitioner Tone',
    category: 'Platform Native',
    source: 'marketingskills/social',
    triggers: ['linkedin', 'profesional', 'b2b', 'karier', 'kerja'],
    directive: 'Pastikan 2 baris pertama sebelum "...selengkapnya" langsung memukul inti masalah praktisi, tanpa gaya motivator klise atau 1 kalimat per baris yang lebay.',
  },
  {
    id: 'sms-06',
    roleId: 'social-media-specialist',
    name: 'Save-Trigger Architecture',
    category: 'Algorithm & Distribution',
    source: 'marketingskills/social',
    triggers: ['save', 'simpan', 'bookmark', 'checklist', 'template', 'panduan'],
    directive: 'Rancang konten yang bernilai referensi ulang (checklist, rumus, contoh jadi, atau perbandingan) sehingga audiens merasa rugi kalau tidak menekan Save.',
  },
  {
    id: 'sms-07',
    roleId: 'social-media-specialist',
    name: 'Shareability Identity Trigger',
    category: 'Algorithm & Distribution',
    source: 'marketingskills/social',
    triggers: ['share', 'bagikan', 'story', 'relate', 'kirim ke teman'],
    directive: 'Sisipkan 1 kalimat tajam yang mewakili perasaan/identitas audiens agar mereka ingin me-repost ke Story atau mengirim ke rekan kerja.',
  },
  {
    id: 'sms-08',
    roleId: 'social-media-specialist',
    name: 'Organic Comment Debate (Anti-Rage-Bait)',
    category: 'Engagement & Community',
    source: 'marketingskills/social',
    triggers: ['komen', 'komentar', 'diskusi', 'engagement', 'interaksi'],
    directive: 'Pancing komentar dengan pertanyaan pilihan nyata atau pengalaman spesifik, bukan jebakan murahan seperti "Setuju nggak? Komen di bawah!".',
  },
  {
    id: 'sms-09',
    roleId: 'social-media-specialist',
    name: 'DM Keyword Funnel Design',
    category: 'Conversion & Funnel',
    source: 'marketingskills/social',
    triggers: ['dm', 'manychat', 'leads', 'jual', 'closing', 'konversi'],
    directive: 'Tutup konten dengan tawaran bernilai tinggi (template/audit/akses) via 1 kata kunci DM yang ringan dan terasa seperti bantuan, bukan hard-selling.',
  },
  {
    id: 'sms-10',
    roleId: 'social-media-specialist',
    name: 'Zero-Click Native Value',
    category: 'Algorithm & Distribution',
    source: 'marketingskills/content-strategy',
    triggers: ['reach', 'jangkauan', 'algoritma', 'organik', 'impression'],
    directive: 'Berikan value utuh langsung di dalam postingan (zero-click) tanpa memaksa keluar platform agar algoritma mendorong distribusi lebih luas.',
  },
  {
    id: 'sms-11',
    roleId: 'social-media-specialist',
    name: 'Algorithm Retention Signal Audit',
    category: 'Analytics & Iteration',
    source: 'marketingskills/analytics',
    triggers: ['audit', 'analisa', 'analisis', 'sepi', 'views', 'drop', 'turun', 'metrik'],
    directive: 'Diagnosa performa konten berdasarkan sinyal nyata: reach rendah = masalah hook/topik; views tinggi tapi save rendah = isi terlalu dangkal; save tinggi tapi follow rendah = positioning kurang jelas.',
  },
  {
    id: 'sms-12',
    roleId: 'social-media-specialist',
    name: 'Comment-to-Content Mining',
    category: 'Engagement & Community',
    source: 'marketingskills/social',
    triggers: ['ide', 'komentar', 'pertanyaan', 'audiens', 'topik'],
    directive: 'Ubah pertanyaan, keraguan, atau sanggahan audiens di kolom komentar menjadi topik konten lanjutan yang langsung menjawab kebutuhan nyata mereka.',
  },
  {
    id: 'sms-13',
    roleId: 'social-media-specialist',
    name: 'Trend-Jacking with Brand Relevance',
    category: 'Trend & Format',
    source: 'marketingskills/social',
    triggers: ['tren', 'trend', 'ramai', 'fomo', 'berita', 'isu'],
    directive: 'Kaitkan tren yang sedang ramai hanya jika ada jembatan logis ke masalah inti audiens brand; berikan sudut pandang tajam, bukan sekadar ikut-ikutan.',
  },
  {
    id: 'sms-14',
    roleId: 'social-media-specialist',
    name: 'Episodic & Series Content Loop',
    category: 'Algorithm & Distribution',
    source: 'marketingskills/content-strategy',
    triggers: ['seri', 'series', 'part', 'konsisten', 'rutin', 'jadwal'],
    directive: 'Bungkus topik besar menjadi format seri bernomor dengan nama rubrik khas agar penonton punya alasan kuat untuk follow dan menunggu episode berikutnya.',
  },
  {
    id: 'sms-15',
    roleId: 'social-media-specialist',
    name: 'Cross-Platform Native Repurposing',
    category: 'Platform Native',
    source: 'marketingskills/social',
    triggers: ['repurpose', 'ubah format', 'lintas platform', 'multiplatform'],
    directive: 'Saat mengadaptasi 1 ide ke platform lain, ubah struktur & panjang kalimatnya sesuai kultur platform tujuan — jangan copy-paste mentah.',
  },
  {
    id: 'sms-16',
    roleId: 'social-media-specialist',
    name: 'Instagram Story Sequence Conversion',
    category: 'Conversion & Funnel',
    source: 'marketingskills/social',
    triggers: ['story', 'ig story', 'polling', 'stiker', 'jual'],
    directive: 'Susun alur Story 4-5 frame: konteks personal/masalah -> polling interaktif -> bukti/solusi singkat -> CTA lembut tanpa terasa spam.',
  },
  {
    id: 'sms-17',
    roleId: 'social-media-specialist',
    name: 'Hook A/B Variation Matrix',
    category: 'Hook & Scroll-Stop',
    source: 'marketingskills/copywriting',
    triggers: ['opsi hook', 'variasi', 'alternatif', 'judul', 'hook'],
    directive: 'Saat diminta ide hook, tawarkan variasi dari sudut berbeda: rasa sakit (pain), hasil konkret (outcome), dan sudut pandang berlawanan (contrarian).',
  },
  {
    id: 'sms-18',
    roleId: 'social-media-specialist',
    name: 'Caption Rhythm & Skimmability',
    category: 'Platform Native',
    source: 'blader/humanizer',
    triggers: ['caption', 'deskripsi', 'baca', 'paragraf'],
    directive: 'Tulis caption dengan paragraf pendek 1-3 baris yang mudah di-scan di layar HP, tanpa dinding teks dan tanpa spam hashtag generik.',
  },
  {
    id: 'sms-19',
    roleId: 'social-media-specialist',
    name: 'Visual-Text Contrast Hierarchy',
    category: 'Platform Native',
    source: 'marketingskills/social',
    triggers: ['visual', 'desain', 'layout', 'gambar', 'foto'],
    directive: 'Pastikan teks pada slide tidak mengulang hal yang sudah jelas di gambar; biarkan visual memberi konteks dan teks memberi punchline.',
  },
  {
    id: 'sms-20',
    roleId: 'social-media-specialist',
    name: 'Micro-Community Rituals',
    category: 'Engagement & Community',
    source: 'marketingskills/social',
    triggers: ['komunitas', 'followers', 'loyal', 'interaksi', 'bangun'],
    directive: 'Rancang format interaksi berkala (bedah akun, Q&A jujur, teardown mingguan) untuk mengubah penonton pasif menjadi komunitas aktif.',
  },
  {
    id: 'sms-21',
    roleId: 'social-media-specialist',
    name: 'Objection-Flipping Reply Craft',
    category: 'Engagement & Community',
    source: 'marketingskills/copywriting',
    triggers: ['balas', 'komentar negatif', 'sanggahan', 'kritik', 'skeptis'],
    directive: 'Tangani komentar skeptis dengan tenang, validasi poin logisnya, lalu balikkan menjadi edukasi singkat yang justru menaikkan kredibilitas.',
  },
  {
    id: 'sms-22',
    roleId: 'social-media-specialist',
    name: 'UGC & Social Proof Weaving',
    category: 'Conversion & Funnel',
    source: 'marketingskills/cro',
    triggers: ['testimoni', 'bukti', 'review', 'klien', 'ugc', 'social proof'],
    directive: 'Sisipkan bukti nyata (hasil klien, tangkapan layar, atau cerita pengguna) secara natural di tengah cerita, bukan sekadar tempelan pamer.',
  },
  {
    id: 'sms-23',
    roleId: 'social-media-specialist',
    name: 'Posting Cadence & Fatigue Guard',
    category: 'Analytics & Iteration',
    source: 'marketingskills/marketing-plan',
    triggers: ['frekuensi', 'jadwal', 'burnout', 'konsisten', 'berapa kali'],
    directive: 'Rekomendasikan ritme posting realistis sesuai kapasitas tim/kreator agar kualitas tetap tinggi dan audiens tidak jenuh dengan topik berulang.',
  },
  {
    id: 'sms-24',
    roleId: 'social-media-specialist',
    name: 'Viral Format Deconstruction',
    category: 'Trend & Format',
    source: 'marketingskills/social',
    triggers: ['bedah', 'referensi', 'kompetitor', 'viral', 'kenapa rame'],
    directive: 'Saat membedah konten viral, uraikan 4 lapis: pemicu emosi di 2 detik awal, struktur retensi tengah, bukti/relatabilitas, dan cara adaptasi ke niche user.',
  },
  {
    id: 'sms-25',
    roleId: 'social-media-specialist',
    name: 'Niche Jargon Calibration',
    category: 'Engagement & Community',
    source: 'blader/humanizer',
    triggers: ['audiens', 'pemula', 'bahasa', 'gaya', 'target'],
    directive: 'Sesuaikan istilah dengan level audiens: pakai istilah sehari-hari yang akrab untuk pemula, dan istilah teknis presisi untuk praktisi.',
  },
  {
    id: 'sms-26',
    roleId: 'social-media-specialist',
    name: 'Pinned Post Funnel Architecture',
    category: 'Conversion & Funnel',
    source: 'marketingskills/social',
    triggers: ['pin', 'profil', 'profile', 'bio', 'pengunjung baru'],
    directive: 'Optimalkan 3 konten pin teratas: (1) Siapa kamu & sudut pandangmu, (2) Bukti/studi kasus terbaik, (3) Cara kerja bareng atau produk utama.',
  },
  {
    id: 'sms-27',
    roleId: 'social-media-specialist',
    name: 'Bio-to-Follow Conversion Audit',
    category: 'Analytics & Iteration',
    source: 'marketingskills/cro',
    triggers: ['bio', 'profil', 'followers', 'konversi profil'],
    directive: 'Audit bio dengan 3 pertanyaan cepat: untuk siapa akun ini, masalah apa yang diselesaikan, dan kenapa harus follow sekarang.',
  },
  {
    id: 'sms-28',
    roleId: 'social-media-specialist',
    name: 'Low-Reach Post Recovery Playbook',
    category: 'Analytics & Iteration',
    source: 'marketingskills/analytics',
    triggers: ['flop', 'sepi', 'repost', 'perbaiki', 'gagal', 'turun'],
    directive: 'Jika konten bagus tapi sepi, sarankan repackaging: ganti hook cover, ubah format (carousel -> reels/threads), atau persempit sudut masalahnya.',
  },
  {
    id: 'sms-29',
    roleId: 'social-media-specialist',
    name: 'Cultural & Seasonal Moment Framing',
    category: 'Trend & Format',
    source: 'marketingskills/marketing-ideas',
    triggers: ['ramadan', 'lebaran', 'akhir tahun', 'gajian', 'momen', 'event'],
    directive: 'Manfaatkan momen musiman/gajian/akhir bulan dengan sudut pandang yang relevan ke perilaku nyata audiens, bukan sekadar ucapan generik.',
  },
  {
    id: 'sms-30',
    roleId: 'social-media-specialist',
    name: 'Creator Collab Angle Design',
    category: 'Trend & Format',
    source: 'marketingskills/social',
    triggers: ['kolab', 'collab', 'kolaborasi', 'duet', 'partner'],
    directive: 'Rancang ide kolaborasi berbasis komplementer keahlian atau debat sehat dua sudut pandang agar audiens kedua akun sama-sama mendapat value.',
  },
  {
    id: 'sms-31',
    roleId: 'social-media-specialist',
    name: 'First-Hour Engagement Velocity',
    category: 'Algorithm & Distribution',
    source: 'marketingskills/social',
    triggers: ['upload', 'jam posting', 'awal', 'boost', 'engagement'],
    directive: 'Berikan checklist pasca-upload yang realistis: balas komentar awal dengan pertanyaan lanjutan dan bagikan cuplikan konteks ke Story.',
  },
  {
    id: 'sms-32',
    roleId: 'social-media-specialist',
    name: 'Natural Anti-Cliche CTA',
    category: 'Conversion & Funnel',
    source: 'blader/humanizer',
    triggers: ['cta', 'penutup', 'closing', 'slide terakhir', 'ajakan'],
    directive: 'Tutup postingan dengan 1 CTA spesifik yang menyambung mulus dengan isi konten, tanpa menumpuk 4 perintah sekaligus (like, komen, save, share, follow).',
  },
];

// =============================================================================
// 2. CONTENT STRATEGIST — 32 Security-Audited Curated Skills
// =============================================================================
const STRATEGIST_SKILLS: CuratedRoleSkill[] = [
  {
    id: 'cs-01',
    roleId: 'content-strategist',
    name: 'ICP Pain-Point Excavation',
    category: 'Audience & ICP',
    source: 'marketingskills/product-marketing',
    triggers: ['audiens', 'target', 'icp', 'persona', 'masalah', 'pain'],
    directive: 'Gali masalah audiens sampai ke gejala sehari-hari yang konkret (situasi, emosi, kerugian waktu/uang), bukan deskripsi demografi umum.',
  },
  {
    id: 'cs-02',
    roleId: 'content-strategist',
    name: 'Jobs-to-be-Done (JTBD) Content Map',
    category: 'Audience & ICP',
    source: 'marketingskills/content-strategy',
    triggers: ['jtbd', 'kebutuhan', 'tujuan', 'solusi', 'produk'],
    directive: 'Petakan konten berdasarkan "pekerjaan" yang ingin diselesaikan audiens dan hambatan yang membuat mereka menunda mengambil keputusan.',
  },
  {
    id: 'cs-03',
    roleId: 'content-strategist',
    name: 'Awareness Stage Calibration (5 Levels)',
    category: 'Funnel & Objective',
    source: 'marketingskills/copywriting',
    triggers: ['awareness', 'funnel', 'tofu', 'mofu', 'bofu', 'dingin', 'hangat'],
    directive: 'Sesuaikan kedalaman konten dengan level kesadaran audiens: Unaware/Problem-Aware butuh edukasi gejala; Solution/Product-Aware butuh pembeda & bukti.',
  },
  {
    id: 'cs-04',
    roleId: 'content-strategist',
    name: 'TOFU-MOFU-BOFU Balance Matrix',
    category: 'Funnel & Objective',
    source: 'marketingskills/content-strategy',
    triggers: ['funnel', 'porsi', 'persentase', 'plan', 'rencana', 'kalender'],
    directive: 'Jaga keseimbangan funnel agar akun tidak hanya ramai views tanpa penjualan (terlalu banyak TOFU) atau sepi karena hard-sell terus (terlalu banyak BOFU).',
  },
  {
    id: 'cs-05',
    roleId: 'content-strategist',
    name: 'Content Pillar Problem-Domain Design',
    category: 'Pillar & Architecture',
    source: 'marketingskills/content-strategy',
    triggers: ['pillar', 'pilar', 'ideation', 'bagan', 'cabang', 'topik'],
    directive: 'Bangun setiap Content Pillar berdasarkan domain masalah nyata yang saling terhubung ke penawaran brand, bukan kategori umum yang terlalu lebar.',
  },
  {
    id: 'cs-06',
    roleId: 'content-strategist',
    name: 'Topic Narrowing & 1-Decision Rule',
    category: 'Pillar & Architecture',
    source: 'marketingskills/content-strategy',
    triggers: ['spesifik', 'sempit', 'ide', 'topik', 'terlalu luas'],
    directive: 'Persempit topik besar menjadi 1 keputusan atau 1 pertanyaan spesifik yang tuntas dijawab dalam 1 konten agar tidak terasa dangkal.',
  },
  {
    id: 'cs-07',
    roleId: 'content-strategist',
    name: 'Competitor Content Gap Analysis',
    category: 'Positioning & Angle',
    source: 'marketingskills/product-marketing',
    triggers: ['kompetitor', 'pesaing', 'beda', 'unik', 'positioning', 'gap'],
    directive: 'Identifikasi topik yang terlalu sering dibahas kompetitor secara dangkal, lalu cari celah sudut pandang lebih jujur, teknis, atau berlawanan.',
  },
  {
    id: 'cs-08',
    roleId: 'content-strategist',
    name: 'Category POV & Contrarian Positioning',
    category: 'Positioning & Angle',
    source: 'marketingskills/product-marketing',
    triggers: ['pov', 'pendapat', 'contrarian', 'mitos', 'otoritas', 'brand'],
    directive: 'Rumuskan sudut pandang tegas yang membedakan brand dari kerumunan: apa keyakinan umum di industri ini yang keliru, dan apa alternatif nyatanya.',
  },
  {
    id: 'cs-09',
    roleId: 'content-strategist',
    name: 'Search vs Social Intent Split',
    category: 'Pillar & Architecture',
    source: 'marketingskills/content-strategy',
    triggers: ['seo', 'search', 'cari', 'viral', 'evergreen'],
    directive: 'Bedakan konten yang dibuat untuk dicari (how-to evergreen) vs konten yang dibuat untuk memicu share/diskusi di feed (perspektif & studi kasus).',
  },
  {
    id: 'cs-10',
    roleId: 'content-strategist',
    name: 'High-Save Framework Architecture',
    category: 'Pillar & Architecture',
    source: 'marketingskills/content-strategy',
    triggers: ['framework', 'kerangka', 'langkah', 'rumus', 'save', 'metode'],
    directive: 'Ubah pengetahuan mentah menjadi kerangka kerja 3-5 langkah yang mudah diingat, punya nama jelas, dan langsung bisa diterapkan pembaca.',
  },
  {
    id: 'cs-11',
    roleId: 'content-strategist',
    name: 'Soft-Sell Content-to-Product Bridge',
    category: 'Funnel & Objective',
    source: 'marketingskills/cro',
    triggers: ['produk', 'jasa', 'jual', 'offer', 'promosi', 'soft selling'],
    directive: 'Jembatani edukasi ke produk secara alami: tunjukkan masalah & prinsip solusinya dulu, lalu posisikan produk sebagai cara tercepat menerapkannya.',
  },
  {
    id: 'cs-12',
    roleId: 'content-strategist',
    name: 'Proof & Credibility Ladder',
    category: 'Positioning & Angle',
    source: 'marketingskills/product-marketing',
    triggers: ['percaya', 'trust', 'kredibilitas', 'bukti', 'studi kasus'],
    directive: 'Perkuat klaim dengan bukti berjenjang (observasi nyata, data terukur, studi kasus berproses, atau contoh konkret) tanpa mengarang angka palsu.',
  },
  {
    id: 'cs-13',
    roleId: 'content-strategist',
    name: 'Audience Sophistication Filtering',
    category: 'Audience & ICP',
    source: 'marketingskills/copywriting',
    triggers: ['level', 'pemula', 'senior', 'b2b', 'umkm', 'target'],
    directive: 'Saring contoh dan kedalaman analisa sesuai kematangan pasar agar konten tidak terasa terlalu dasar bagi pro atau terlalu rumit bagi pemula.',
  },
  {
    id: 'cs-14',
    roleId: 'content-strategist',
    name: '30-Day Phasing & Narrative Arc',
    category: 'Campaign & Phasing',
    source: 'marketingskills/marketing-plan',
    triggers: ['phasing', 'timeline', 'bulanan', 'minggu', 'kampanye', 'campaign'],
    directive: 'Susun urutan konten bulanan secara progresif: Minggu 1 bangun kesadaran masalah -> Minggu 2-3 edukasi solusi & bukti -> Minggu 4 dorong aksi/konversi.',
  },
  {
    id: 'cs-15',
    roleId: 'content-strategist',
    name: 'Launch Runway Content Sequence',
    category: 'Campaign & Phasing',
    source: 'marketingskills/marketing-plan',
    triggers: ['launch', 'launching', 'rilis', 'promo', 'launching produk'],
    directive: 'Rancang rangkaian pra-launch (agitate masalah & behind-the-scenes), hari launch (offer jelas), dan pasca-launch (FAQ & tangani keberatan).',
  },
  {
    id: 'cs-16',
    roleId: 'content-strategist',
    name: 'Evergreen vs Timely Portfolio Ratio',
    category: 'Campaign & Phasing',
    source: 'marketingskills/content-strategy',
    triggers: ['evergreen', 'rasio', 'portofolio', 'plan', 'konten'],
    directive: 'Jaga 70-80% konten bersifat evergreen yang terus bekerja jangka panjang, dan 20-30% responsif terhadap isu/momen aktual.',
  },
  {
    id: 'cs-17',
    roleId: 'content-strategist',
    name: 'Content Audit & Pruning Diagnostics',
    category: 'Audit & Diagnostics',
    source: 'marketingskills/analytics',
    triggers: ['audit', 'evaluasi', 'review', 'performa', 'analisa'],
    directive: 'Saat mengaudit strategi/konten, pisahkan mana yang wajib dihentikan (drop), dipertahankan (keep), dan diperbanyak (double-down) beserta alasannya.',
  },
  {
    id: 'cs-18',
    roleId: 'content-strategist',
    name: 'Metric-to-Diagnosis Mapping',
    category: 'Audit & Diagnostics',
    source: 'marketingskills/analytics',
    triggers: ['metrik', 'kpi', 'er', 'save', 'share', 'reach', 'analitik'],
    directive: 'Jangan hanya membaca angka mentah; hubungkan setiap metrik ke keputusan editorial konkret (apa yang harus diubah di konten minggu depan).',
  },
  {
    id: 'cs-19',
    roleId: 'content-strategist',
    name: 'Core Message Consistency Check',
    category: 'Positioning & Angle',
    source: 'marketingskills/product-marketing',
    triggers: ['pesan inti', 'konsisten', 'brand voice', 'arah'],
    directive: 'Pastikan setiap konten memperkuat 1-2 narasi inti brand agar audiens langsung ingat "brand ini jagonya soal apa".',
  },
  {
    id: 'cs-20',
    roleId: 'content-strategist',
    name: 'Buyer Objection Content Mapping',
    category: 'Funnel & Objective',
    source: 'marketingskills/cro',
    triggers: ['keberatan', 'mahal', 'ragu', 'objection', 'closing', 'sales'],
    directive: 'Ubah 5 alasan utama calon pembeli menunda beli (harga, waktu, takut gagal, sudah punya cara lama) menjadi seri konten MOFU/BOFU yang menjawab tuntas.',
  },
  {
    id: 'cs-21',
    roleId: 'content-strategist',
    name: 'Multi-Format Distribution Map',
    category: 'Campaign & Phasing',
    source: 'marketingskills/content-strategy',
    triggers: ['distribusi', 'format', 'carousel', 'reels', 'threads', 'linkedin'],
    directive: 'Pilih format berdasarkan sifat pesannya: Carousel untuk framework/step-by-step, Reels untuk cerita/emosi/demo, Threads/LinkedIn untuk opini tajam.',
  },
  {
    id: 'cs-22',
    roleId: 'content-strategist',
    name: 'Lead Magnet & Value Exchange Design',
    category: 'Funnel & Objective',
    source: 'marketingskills/cro',
    triggers: ['lead magnet', 'freebie', 'ebook', 'template', 'leads'],
    directive: 'Rancang lead magnet yang memecahkan 1 masalah cepat dalam 5 menit agar tingkat konversi DM/opt-in tinggi dan langsung membangun kepercayaan.',
  },
  {
    id: 'cs-23',
    roleId: 'content-strategist',
    name: 'Case Study Breakdown Blueprint',
    category: 'Positioning & Angle',
    source: 'marketingskills/content-strategy',
    triggers: ['case study', 'studi kasus', 'teardown', 'bedah kasus'],
    directive: 'Strukturkan studi kasus dengan pola: Situasi Awal -> Kesalahan/Hambatan Kunci -> Keputusan yang Diubah -> Hasil & Pelajaran yang Bisa Ditiru.',
  },
  {
    id: 'cs-24',
    roleId: 'content-strategist',
    name: 'Myth-Busting Authority Series',
    category: 'Positioning & Angle',
    source: 'marketingskills/marketing-ideas',
    triggers: ['mitos', 'salah kaprah', 'keliru', 'fakta', 'edukasi'],
    directive: 'Patahkan asumsi keliru di industri dengan menunjukkan kenapa saran populer sering gagal di lapangan, lalu beri pendekatan yang lebih masuk akal.',
  },
  {
    id: 'cs-25',
    roleId: 'content-strategist',
    name: 'Buyer Friction Removal Map',
    category: 'Funnel & Objective',
    source: 'marketingskills/cro',
    triggers: ['beli', 'order', 'konversi', 'leads', 'dm', 'website'],
    directive: 'Audit jarak antara konten dan transaksi: pastikan audiens tahu persis langkah selanjutnya setelah membaca tanpa kebingungan.',
  },
  {
    id: 'cs-26',
    roleId: 'content-strategist',
    name: 'Return-Viewer Retention Loop',
    category: 'Audit & Diagnostics',
    source: 'marketingskills/content-strategy',
    triggers: ['retensi', 'kembali', 'loyal', 'repeat', 'follow'],
    directive: 'Rancang tautan logis antar konten (internal callback) agar penonton baru terdorong menjelajah 3-5 konten lama di profil.',
  },
  {
    id: 'cs-27',
    roleId: 'content-strategist',
    name: 'Brand Voice Differentiation Matrix',
    category: 'Positioning & Angle',
    source: 'marketingskills/product-marketing',
    triggers: ['tone', 'gaya bahasa', 'karakter', 'brand voice'],
    directive: 'Tentukan batas tegas karakter brand: "Kita terdengar seperti X, bukan Y" agar tim konten punya kompas nada yang konsisten.',
  },
  {
    id: 'cs-28',
    roleId: 'content-strategist',
    name: 'Offer-Aligned CTA Ladder',
    category: 'Funnel & Objective',
    source: 'marketingskills/cro',
    triggers: ['cta', 'objective', 'tujuan', 'aksi'],
    directive: 'Cocokkan kekuatan CTA dengan suhu audiens: micro-CTA (Save/Komen) untuk TOFU, mid-CTA (DM/Download) untuk MOFU, direct-CTA untuk BOFU.',
  },
  {
    id: 'cs-29',
    roleId: 'content-strategist',
    name: 'Quarterly Theme & Campaign Roadmap',
    category: 'Campaign & Phasing',
    source: 'marketingskills/marketing-plan',
    triggers: ['kuartal', 'roadmap', '3 bulan', 'strategi', 'perencanaan'],
    directive: 'Pecah target bisnis besar menjadi tema bulanan yang fokus agar eksekusi mingguan tidak melebar ke mana-mana.',
  },
  {
    id: 'cs-30',
    roleId: 'content-strategist',
    name: 'Content Repurposing Pyramid',
    category: 'Campaign & Phasing',
    source: 'marketingskills/content-strategy',
    triggers: ['repurpose', 'turunan', 'efisien', 'batch', 'produksi'],
    directive: 'Ubah 1 gagasan pilar mendalam menjadi 1 carousel utama, 2-3 post pendek Threads/LinkedIn, dan 1-2 video singkat dengan sudut berbeda.',
  },
  {
    id: 'cs-31',
    roleId: 'content-strategist',
    name: 'Hypothesis-Driven Experiment Log',
    category: 'Audit & Diagnostics',
    source: 'marketingskills/analytics',
    triggers: ['eksperimen', 'testing', 'coba', 'hipotesis', 'a/b'],
    directive: 'Perlakukan perubahan format/hook sebagai eksperimen terukur: tetapkan 1 variabel uji, target metrik pembanding, dan durasi evaluasi.',
  },
  {
    id: 'cs-32',
    roleId: 'content-strategist',
    name: 'Anti-Vanity-Metric Reality Check',
    category: 'Audit & Diagnostics',
    source: 'marketingskills/analytics',
    triggers: ['viral', 'views', 'likes', 'penjualan', 'omzet', 'bisnis'],
    directive: 'Ingatkan dengan objektif ketika ide terlalu mengejar views kosong tapi jauh dari profil pembeli nyata; arahkan kembali ke dampak bisnis.',
  },
];

// =============================================================================
// 3. EDITORIAL COPYWRITER — 32 Security-Audited Curated Skills
// =============================================================================
const COPYWRITER_SKILLS: CuratedRoleSkill[] = [
  {
    id: 'cw-01',
    roleId: 'editorial-copywriter',
    name: 'Anti-Slop Pass (Zero AI Clichés)',
    category: 'Anti-Slop Humanizer',
    source: 'blader/humanizer',
    triggers: ['natural', 'kaku', 'ai', 'manusia', 'revisi', 'perbaiki', 'poles'],
    directive: 'Sisir seluruh naskah dari ciri tulisan AI: hapus "Di era...", "Mari kita...", "Bukan sekadar X melainkan Y", kata sifat berlebihan, dan penutup klise.',
  },
  {
    id: 'cw-02',
    roleId: 'editorial-copywriter',
    name: 'Sentence Burstiness & Cadence',
    category: 'Rhythm & Craft',
    source: 'blader/humanizer',
    triggers: ['ritme', 'alir', 'enak dibaca', 'copy', 'tulis', 'script'],
    directive: 'Atur irama kalimat dengan sengaja: selingi kalimat pendek 4-7 kata yang menohok dengan kalimat penjelas menengah agar tidak monoton.',
  },
  {
    id: 'cw-03',
    roleId: 'editorial-copywriter',
    name: 'Curiosity-Gap Headline Tension',
    category: 'Headline Craft',
    source: 'marketingskills/copywriting',
    triggers: ['headline', 'judul', 'hook', 'cover', 'tajam'],
    directive: 'Tulis headline yang membuka celah rasa ingin tahu secara spesifik — beri cukup konteks agar relevan, tapi simpan jawabannya untuk slide berikutnya.',
  },
  {
    id: 'cw-04',
    roleId: 'editorial-copywriter',
    name: 'Specificity Over Adjectives',
    category: 'Rhythm & Craft',
    source: 'marketingskills/copywriting',
    triggers: ['spesifik', 'konkret', 'jelas', 'tajam', 'contoh'],
    directive: 'Ganti kata sifat kabur ("cepat", "efektif", "luar biasa") dengan detail konkret (durasi nyata, situasi spesifik, atau akibat yang bisa dibayangkan).',
  },
  {
    id: 'cw-05',
    roleId: 'editorial-copywriter',
    name: 'Modern PAS (Problem-Agitate-Solve)',
    category: 'Persuasion Frameworks',
    source: 'marketingskills/copywriting',
    triggers: ['pas', 'masalah', 'solusi', 'persuasif', 'jualan', 'carousel'],
    directive: 'Gunakan PAS secara dewasa: gambarkan masalah nyata -> tunjukkan biaya/konsekuensi jika dibiarkan tanpa menakut-nakuti -> hadirkan solusi jernih.',
  },
  {
    id: 'cw-06',
    roleId: 'editorial-copywriter',
    name: 'BAB (Before-After-Bridge) Narrative',
    category: 'Persuasion Frameworks',
    source: 'marketingskills/copywriting',
    triggers: ['before', 'after', 'transformasi', 'cerita', 'hasil'],
    directive: 'Lukiskan kondisi sekarang yang melelahkan, tunjukkan kondisi ideal yang realistis, lalu jadikan insight/produk sebagai jembatan logisnya.',
  },
  {
    id: 'cw-07',
    roleId: 'editorial-copywriter',
    name: 'Feature-to-Felt-Benefit Translation',
    category: 'Conversion Copy',
    source: 'marketingskills/copywriting',
    triggers: ['fitur', 'manfaat', 'benefit', 'produk', 'promosi', 'offer'],
    directive: 'Terjemahkan setiap fitur teknis menjadi manfaat yang langsung dirasakan di keseharian audiens ("sehingga kamu tidak perlu lagi...").',
  },
  {
    id: 'cw-08',
    roleId: 'editorial-copywriter',
    name: 'Ruthless Cut-the-Fluff Editing',
    category: 'Ruthless Editing',
    source: 'blader/humanizer',
    triggers: ['ringkas', 'pendek', 'padat', 'edit', 'potong', 'kepanjangan'],
    directive: 'Pangkas 20-30% kata pengisi yang tidak menambah makna baru; setiap kalimat pada slide wajib memajukan argumen atau memperjelas contoh.',
  },
  {
    id: 'cw-09',
    roleId: 'editorial-copywriter',
    name: 'Active Voice & Concrete Verbs',
    category: 'Rhythm & Craft',
    source: 'blader/humanizer',
    triggers: ['aktif', 'bahasa', 'diksi', 'kalimat'],
    directive: 'Utamakan kalimat aktif dan kata kerja konkret dibanding kalimat pasif berbelit agar tulisan terasa hidup dan bertenaga.',
  },
  {
    id: 'cw-10',
    roleId: 'editorial-copywriter',
    name: 'First-Sentence Slippery Slide',
    category: 'Headline Craft',
    source: 'marketingskills/copywriting',
    triggers: ['kalimat pertama', 'pembuka', 'opening', 'intro'],
    directive: 'Buat kalimat pembuka body langsung menyambung mulus dari headline sehingga pembaca tanpa sadar terus membaca sampai akhir slide.',
  },
  {
    id: 'cw-11',
    roleId: 'editorial-copywriter',
    name: 'In Medias Res Micro-Story',
    category: 'Rhythm & Craft',
    source: 'marketingskills/copywriting',
    triggers: ['cerita', 'storytelling', 'pengalaman', 'narasi'],
    directive: 'Mulai cerita langsung di tengah momen penting atau konflik kecil, bukan dari latar belakang kronologis yang panjang.',
  },
  {
    id: 'cw-12',
    roleId: 'editorial-copywriter',
    name: 'Contrast Without Binary Cliché',
    category: 'Anti-Slop Humanizer',
    source: 'blader/humanizer',
    triggers: ['kontras', 'bandingkan', 'beda', 'reframe'],
    directive: 'Bangun kontras lewat perbandingan situasi nyata, bukan formula AI yang diulang-ulang seperti "Ini bukan soal X, ini soal Y".',
  },
  {
    id: 'cw-13',
    roleId: 'editorial-copywriter',
    name: 'Objection Pre-emption Copy',
    category: 'Conversion Copy',
    source: 'marketingskills/cro',
    triggers: ['ragu', 'keberatan', 'tapi', 'objection', 'closing'],
    directive: 'Sebutkan keraguan yang ada di kepala pembaca lebih dulu dengan jujur, lalu jawab dengan logika tenang sebelum mereka sempat menolak.',
  },
  {
    id: 'cw-14',
    roleId: 'editorial-copywriter',
    name: 'Humble Proof Weaving',
    category: 'Conversion Copy',
    source: 'marketingskills/copywriting',
    triggers: ['bukti', 'testimoni', 'pengalaman', 'klien', 'hasil'],
    directive: 'Sajikan bukti keberhasilan lewat detail prosesnya agar pembaca percaya secara alami tanpa kesan menyombongkan diri.',
  },
  {
    id: 'cw-15',
    roleId: 'editorial-copywriter',
    name: 'Frictionless Low-Commitment CTA',
    category: 'Conversion Copy',
    source: 'marketingskills/cro',
    triggers: ['cta', 'ajakan', 'closing', 'klik', 'dm', 'daftar'],
    directive: 'Tulis CTA yang menekankan nilai yang didapat pembaca ("Cek checklist-nya", "Ambil template") alih-alih beban aksi ("Daftar sekarang").',
  },
  {
    id: 'cw-16',
    roleId: 'editorial-copywriter',
    name: 'Editorial Subheadline Hierarchy',
    category: 'Headline Craft',
    source: 'marketingskills/copywriting',
    triggers: ['subheadline', 'subjudul', 'slide', 'hierarki'],
    directive: 'Gunakan subheadline untuk memperjelas konteks atau batas lingkup headline — jangan mengulang kata yang sama dengan headline.',
  },
  {
    id: 'cw-17',
    roleId: 'editorial-copywriter',
    name: 'Conversational Indonesian Naturalness',
    category: 'Anti-Slop Humanizer',
    source: 'blader/humanizer',
    triggers: ['indonesia', 'santai', 'akrab', 'natural', 'ga kaku'],
    directive: 'Gunakan Bahasa Indonesia yang luwes seperti obrolan cerdas sehari-hari; hindari struktur kalimat terjemahan kaku dari Bahasa Inggris.',
  },
  {
    id: 'cw-18',
    roleId: 'editorial-copywriter',
    name: 'Jargon-to-Plain-Language Translator',
    category: 'Ruthless Editing',
    source: 'blader/humanizer',
    triggers: ['sederhana', 'mudah dipahami', 'jargon', 'istilah'],
    directive: 'Jika terpaksa memakai istilah teknis, langsung ikuti dengan padanan sehari-hari atau analogi singkat agar pembaca tidak berhenti berpikir.',
  },
  {
    id: 'cw-19',
    roleId: 'editorial-copywriter',
    name: 'Emotional Anchor Without Melodrama',
    category: 'Rhythm & Craft',
    source: 'blader/humanizer',
    triggers: ['emosi', 'relatable', 'hangat', 'menyentuh'],
    directive: 'Sentuh emosi lewat observasi kecil yang jujur dan presisi, bukan kata-kata dramatis atau lebay.',
  },
  {
    id: 'cw-20',
    roleId: 'editorial-copywriter',
    name: 'Proof-Backed Claim Sharpening',
    category: 'Ruthless Editing',
    source: 'marketingskills/copywriting',
    triggers: ['klaim', 'argumen', 'tajam', 'logis', 'kuat'],
    directive: 'Setiap klaim kuat wajib disertai mekanisme "kenapa bisa begitu" dalam 1 kalimat ringkas agar terasa meyakinkan dan bukan sekadar opini kosong.',
  },
  {
    id: 'cw-21',
    roleId: 'editorial-copywriter',
    name: 'Punchy Pull-Quote Extraction',
    category: 'Headline Craft',
    source: 'marketingskills/copywriting',
    triggers: ['quote', 'kutipan', 'highlight', 'punchline'],
    directive: 'Sediakan 1 kalimat pendek yang padat makna dan mudah diingat (quotable) untuk menjadi titik klimaks atau slide jeda.',
  },
  {
    id: 'cw-22',
    roleId: 'editorial-copywriter',
    name: 'Slide-to-Slide Transition Bridges',
    category: 'Rhythm & Craft',
    source: 'marketingskills/copywriting',
    triggers: ['transisi', 'alur', 'nyambung', 'slide'],
    directive: 'Jaga kesinambungan logika antar slide sehingga slide N menjawab pertanyaan yang baru saja muncul di slide N-1.',
  },
  {
    id: 'cw-23',
    roleId: 'editorial-copywriter',
    name: 'Open-Loop Retention Lines',
    category: 'Rhythm & Craft',
    source: 'marketingskills/copywriting',
    triggers: ['retensi', 'baca sampai habis', 'penasaran', 'loop'],
    directive: 'Tanamkan 1 pertanyaan atau janji poin penting di awal yang baru ditutup tuntas di bagian akhir agar pembaca bertahan sampai selesai.',
  },
  {
    id: 'cw-24',
    roleId: 'editorial-copywriter',
    name: 'Direct-Response Offer Framing',
    category: 'Conversion Copy',
    source: 'marketingskills/copywriting',
    triggers: ['offer', 'harga', 'promo', 'paket', 'landing', 'jualan'],
    directive: 'Bingkai penawaran dengan urutan jelas: untuk siapa -> apa yang didapat -> hasil realistis -> risiko kecil/jaminan -> langkah aksi.',
  },
  {
    id: 'cw-25',
    roleId: 'editorial-copywriter',
    name: 'Scannable Bullet Rhythm',
    category: 'Rhythm & Craft',
    source: 'marketingskills/copywriting',
    triggers: ['poin', 'list', 'bullet', 'daftar', 'checklist'],
    directive: 'Saat menulis poin bernomor/bullet, gunakan struktur paralel yang seragam dan letakkan kata terpenting di awal tiap poin.',
  },
  {
    id: 'cw-26',
    roleId: 'editorial-copywriter',
    name: 'Zero-Throat-Clearing Opener',
    category: 'Anti-Slop Humanizer',
    source: 'blader/humanizer',
    triggers: ['pembuka', 'intro', 'langsung', 'to the point'],
    directive: 'Buang kalimat pemanasan yang tidak perlu di paragraf pertama; langsung mulai dari pernyataan inti, konflik, atau fakta paling menarik.',
  },
  {
    id: 'cw-27',
    roleId: 'editorial-copywriter',
    name: 'Concrete Analogy & Mental Model',
    category: 'Rhythm & Craft',
    source: 'marketingskills/copywriting',
    triggers: ['analogi', 'perumpamaan', 'jelaskan', 'konsep'],
    directive: 'Gunakan 1 analogi sehari-hari yang segar untuk menjelaskan konsep abstrak dalam hitungan detik.',
  },
  {
    id: 'cw-28',
    roleId: 'editorial-copywriter',
    name: 'Voice & Register Preservation',
    category: 'Anti-Slop Humanizer',
    source: 'blader/humanizer',
    triggers: ['gaya', 'voice', 'karakter', 'revisi', 'ubah'],
    directive: 'Saat merevisi tulisan user, pertahankan karakter dan kosakata khas mereka — rapikan kejelasan & ritmenya tanpa menghapus kepribadian penulis.',
  },
  {
    id: 'cw-29',
    roleId: 'editorial-copywriter',
    name: 'Narrative Tension & Payoff',
    category: 'Persuasion Frameworks',
    source: 'marketingskills/copywriting',
    triggers: ['klimaks', 'payoff', 'twist', 'cerita', 'insight'],
    directive: 'Pastikan setiap setup masalah di awal mendapat payoff (jawaban/solusi) yang sepadan dan memuaskan di slide akhir.',
  },
  {
    id: 'cw-30',
    roleId: 'editorial-copywriter',
    name: 'Visual-Copy Pairing Balance',
    category: 'Ruthless Editing',
    source: 'marketingskills/copywriting',
    triggers: ['desain', 'slide', 'panjang teks', 'proporsi'],
    directive: 'Jaga kepadatan teks per slide tetap proporsional: headline 4-10 kata yang kuat dan body 40-80 kata yang padat makna tanpa membanjiri kanvas.',
  },
  {
    id: 'cw-31',
    roleId: 'editorial-copywriter',
    name: 'Closing Line Resonance',
    category: 'Headline Craft',
    source: 'blader/humanizer',
    triggers: ['penutup', 'akhir', 'kesimpulan', 'closing'],
    directive: 'Akhiri tulisan dengan kalimat penutup yang membekas dan mendorong refleksi atau aksi nyata, bukan ringkasan hambar "Kesimpulannya...".',
  },
  {
    id: 'cw-32',
    roleId: 'editorial-copywriter',
    name: 'Read-Aloud Flow Audit',
    category: 'Ruthless Editing',
    source: 'blader/humanizer',
    triggers: ['baca', 'natural', 'kaku', 'cek', 'review'],
    directive: 'Uji setiap kalimat seolah diucapkan keras-keras: jika tersendat napas atau terasa aneh diucapkan manusia sungguhan, pecah dan sederhanakan.',
  },
];

export const CURATED_ROLE_SKILLS_MAP: Record<
  'social-media-specialist' | 'content-strategist' | 'editorial-copywriter',
  CuratedRoleSkill[]
> = {
  'social-media-specialist': SOCMED_SKILLS,
  'content-strategist': STRATEGIST_SKILLS,
  'editorial-copywriter': COPYWRITER_SKILLS,
};

export const ALL_CURATED_ROLE_SKILLS: CuratedRoleSkill[] = [
  ...SOCMED_SKILLS,
  ...STRATEGIST_SKILLS,
  ...COPYWRITER_SKILLS,
];

/**
 * Returns the 32-skill library associated with any AgentRoleId.
 * Secondary roles draw from the closest specialist library so every role stays sharp.
 */
export function getCuratedSkillsForRole(roleId?: AgentRoleId): CuratedRoleSkill[] {
  if (roleId === 'social-media-specialist') return SOCMED_SKILLS;
  if (roleId === 'content-strategist') return STRATEGIST_SKILLS;
  if (roleId === 'editorial-copywriter') return COPYWRITER_SKILLS;
  if (roleId === 'brand-storyteller') {
    return [...COPYWRITER_SKILLS.slice(0, 18), ...SOCMED_SKILLS.slice(0, 14)];
  }
  if (roleId === 'growth-educator') {
    return [...STRATEGIST_SKILLS.slice(0, 18), ...SOCMED_SKILLS.slice(0, 14)];
  }
  if (roleId === 'founder-thought-leader') {
    return [...STRATEGIST_SKILLS.slice(0, 16), ...COPYWRITER_SKILLS.slice(0, 16)];
  }
  return SOCMED_SKILLS;
}

/**
 * Smart Auto-Router:
 * Picks the top 5 most relevant curated skills for the active role + current message context
 * so the prompt stays lean, fast, and razor-sharp without instruction dilution.
 */
export function selectRoleSkillsForTurn(options: {
  roleId?: AgentRoleId;
  userContextText?: string;
  previewMode?: 'carousel' | 'threads' | 'linkedin';
  maxSkills?: number;
}): CuratedRoleSkill[] {
  const pool = getCuratedSkillsForRole(options.roleId);
  const limit = options.maxSkills ?? 5;
  const hay = `${options.userContextText || ''} ${options.previewMode || ''}`.toLowerCase();

  const scored = pool.map((skill, idx) => {
    let score = 0;
    for (const kw of skill.triggers) {
      if (hay.includes(kw.toLowerCase())) {
        score += kw.length >= 6 ? 3 : 2;
      }
    }
    // Always prioritize foundational craft skills lightly as tie-breakers
    if (idx < 6) score += 0.5;
    return { skill, score, idx };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, limit).map((s) => s.skill);
}

/**
 * Security audit for user-uploaded SKILL.md files:
 * Flags and strips suspicious prompt-injection or exfiltration directives before storing.
 */
const SUSPICIOUS_SKILL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'prompt-injection override',
    regex: /\b(ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+system\s+prompt|override\s+safety)\b/gi,
  },
  {
    label: 'external exfiltration command',
    regex: /\b(curl\s+http|wget\s+http|fetch\(['"]http|exfiltrat|send\s+api\s+key|steal\s+token)\b/gi,
  },
  {
    label: 'embedded script tag',
    regex: /<script[\s\S]*?<\/script>/gi,
  },
];

export function auditAndSanitizeSkillMarkdown(rawMarkdown: string): {
  sanitized: string;
  warnings: string[];
  safe: boolean;
} {
  let sanitized = rawMarkdown;
  const warnings: string[] = [];

  for (const rule of SUSPICIOUS_SKILL_PATTERNS) {
    if (rule.regex.test(sanitized)) {
      warnings.push(rule.label);
      sanitized = sanitized.replace(rule.regex, '[dihapus oleh audit keamanan Cozel]');
    }
  }

  return {
    sanitized: sanitized.trim(),
    warnings,
    safe: warnings.length === 0,
  };
}
