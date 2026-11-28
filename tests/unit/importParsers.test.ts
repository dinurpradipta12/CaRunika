import { describe, expect, it } from 'vitest';
import { validateCanonicalCarousel } from '@/schemas/carouselSchema';
import {
  buildCanonicalFromCsvRows,
  importCsvText,
  parseCsvRaw,
} from '@/services/import/csvImporter';
import { detectImportFormat } from '@/services/import/formatDetector';
import { importJsonCarousel } from '@/services/import/jsonImporter';
import { SAMPLE_CSV_TEMPLATE, SAMPLE_JSON_TEMPLATE, SAMPLE_TXT_TEMPLATE } from '@/services/import/templateDownloads';
import { importTxtScript } from '@/services/import/txtImporter';

describe('Universal Import Engine', () => {
  it('parses valid CSV with Indonesian UTF-8 characters', () => {
    const csv = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
Strategi Konten Lokal,Instagram,1,cover,"Bukan Sekadar Angka — Ini Ceritanya","Memahami audiens di Indonesia membutuhkan kejelasan bahasa, bukan jargon.",Geser dulu,Editorial clean,,editorial-cover,#F8F7F4
Strategi Konten Lokal,Instagram,2,cta,"Simpan & Bagikan ke Tim","Praktikkan minggu ini untuk hasil yang lebih konsisten.",Simpan Post,CTA gelap,,cta-closing,#1F2933`;

    expect(detectImportFormat(csv, 'test.csv')).toBe('csv');
    const result = importCsvText(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.projects).toHaveLength(1);
    expect(result.projects[0].project.title).toBe('Strategi Konten Lokal');
    expect(result.projects[0].slides[0].headline).toContain('Bukan Sekadar Angka — Ini Ceritanya');
    expect(result.projects[0].slides[1].layout).toBe('cta-closing');
  });

  it('reports clear diagnostics for invalid CSV rows with missing headline', () => {
    const invalidCsv = `project_title,platform,slide_number,slide_type,headline,body
Test Deck,Instagram,1,cover,,Body without headline`;

    const result = importCsvText(invalidCsv);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].message).toContain('Missing headline');
  });

  it('supports custom CSV column mapping', () => {
    const customCsv = `carousel_name,judul,isi,urutan
Custom Mapped Deck,Slide Pertama,Penjelasan singkat,1
Custom Mapped Deck,Slide Kedua,Penjelasan lanjutan,2`;

    const raw = parseCsvRaw(customCsv);
    const built = buildCanonicalFromCsvRows(raw.rows, {
      ...raw.inferredMapping,
      project_title: 'carousel_name',
      headline: 'judul',
      body: 'isi',
      slide_number: 'urutan',
    });

    expect(built.errors).toHaveLength(0);
    expect(built.projects[0].project.title).toBe('Custom Mapped Deck');
    expect(built.projects[0].slides).toHaveLength(2);
    expect(built.projects[0].slides[0].headline).toBe('Slide Pertama');
  });

  it('parses structured TXT scripts accurately including sample template', () => {
    expect(detectImportFormat(SAMPLE_TXT_TEMPLATE, 'sample.txt')).toBe('txt');
    const res = importTxtScript(SAMPLE_TXT_TEMPLATE);
    expect(res.errors).toHaveLength(0);
    expect(res.data?.project.title).toBe('Social Media Reporting');
    expect(res.data?.slides).toHaveLength(3);
    expect(res.data?.slides[0].type).toBe('cover');
    expect(res.data?.slides[2].type).toBe('cta');
  });

  it('validates canonical JSON and fenced JSON blocks with Zod', () => {
    const fenced = '```json\n' + SAMPLE_JSON_TEMPLATE + '\n```';
    const res = importJsonCarousel(fenced);
    expect(res.errors).toHaveLength(0);
    expect(res.data?.slides).toHaveLength(3);
  });

  it('handles missing fields gracefully and rejects broken JSON structures', () => {
    const minimalValid = validateCanonicalCarousel({
      project: { title: 'Minimal Deck' },
      slides: [{ headline: 'First Slide' }],
    });
    expect(minimalValid.success).toBe(true);
    expect(minimalValid.data?.slides[0].id).toBe('slide-001');
    expect(minimalValid.data?.slides[0].layout).toBe('editorial-content');

    const invalid = importJsonCarousel('{"project": {"title": ""}, "slides": []}');
    expect(invalid.errors.length).toBeGreaterThan(0);

    const sampleCsv = importCsvText(SAMPLE_CSV_TEMPLATE);
    expect(sampleCsv.errors).toHaveLength(0);
  });

  it('auto-detects and cleanly parses real 8-slide AI CSV even with code fences, space-before-quote, or stale .txt filename', () => {
    const userAiCsv = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,1,cover,"Lelaki Juga Bisa Lelah. Tapi Sering Kali, Dia Tidak Punya Pilihan Untuk Berhenti.","Ada banyak hal yang harus dipikirkan, banyak tanggung jawab yang harus diselesaikan, dan banyak perasaan yang akhirnya hanya disimpan sendiri.","Untuk setiap lelaki yang sedang berjuang diam-diam.","Emotional editorial photography, sosok lelaki duduk sendiri membelakangi kamera, suasana rumah yang tenang, cinematic dan understated","A cinematic editorial photograph of an Indonesian man in his early 30s sitting alone at the edge of his bed, back facing the camera, dim morning light entering through a window, modest contemporary home, introspective atmosphere, muted neutral tones, realistic photography, vertical 4:5 composition",editorial-cover,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,2,content,"Sejak Kapan Lelaki Harus Selalu Kuat?","Seolah-olah menjadi lelaki berarti harus selalu punya jawaban. Harus tahu jalan keluar. Harus bisa diandalkan. Tidak boleh terlihat bingung, apalagi mengeluh.","Padahal, lelaki juga manusia. Bukan mesin yang selalu bisa bekerja tanpa istirahat.","Editorial typography dengan kalimat utama berukuran besar dan ruang kosong yang luas",,big-typography,#FFFFFF
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,3,content,"Ada Tagihan yang Tidak Bisa Menunggu.","Ada kebutuhan rumah yang harus dipenuhi. Ada anak yang perlu diperhatikan. Ada pasangan yang juga punya harapan. Ada masa depan keluarga yang terus dipikirkan.","Bahkan ketika dirinya sendiri sedang tidak baik-baik saja.","Visual keseharian lelaki menghitung pengeluaran rumah tangga di meja makan pada malam hari","Realistic documentary style photograph of an Indonesian father sitting at a dining table late at night, reviewing household bills and expenses with a calculator and notebook, warm dim home lighting, tired but focused expression, authentic middle-class family home, cinematic editorial photography, vertical 4:5",image-text,#F8F7F4
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,4,quote,"Yang Paling Melelahkan Kadang Bukan Pekerjaannya.","Tapi perasaan bahwa semuanya harus bisa dia tanggung sendiri. Tidak boleh gagal. Tidak boleh mengecewakan. Tidak boleh terlihat rapuh.","Karena ada orang-orang yang menggantungkan harapan kepadanya.","Quote editorial dengan tipografi dominan, penekanan pada kalimat tentang menanggung semuanya sendiri",,quote,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,5,content,"Tapi Siapa yang Bertanya, 'Kamu Baik-Baik Saja?'","Kadang lelaki pulang ke rumah dengan kepala penuh masalah, tetapi tetap berusaha tersenyum. Tetap bercanda dengan anak. Tetap menemani pasangan. Seolah hari itu tidak terjadi apa-apa.","Bukan karena tidak punya beban. Mungkin hanya belum tahu harus bercerita kepada siapa.","Foto candid seorang ayah bermain bersama anak di ruang keluarga, kontras antara kehangatan keluarga dan kelelahan yang tersembunyi","Authentic cinematic photograph of an Indonesian father playing gently with his toddler in a modest living room after work, subtle tiredness in his face but genuine affection, warm natural lighting, intimate documentary photography, realistic family moment, vertical 4:5",image-text,#FFFFFF
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,6,content,"Ingat, Kuat Bukan Berarti Harus Memendam Semuanya.","Kamu boleh lelah. Boleh bingung. Boleh merasa gagal. Boleh mengambil waktu untuk beristirahat. Dan tidak ada salahnya meminta bantuan ketika memang sudah tidak sanggup sendirian.","Menjadi kepala keluarga bukan berarti harus menjadi manusia tanpa batas.","Minimal editorial layout dengan tiga frasa pendek yang ditonjolkan: boleh lelah, boleh bercerita, boleh meminta bantuan",,numbered-list,#F8F7F4
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,7,content,"Keluarga Tidak Selalu Membutuhkan Lelaki yang Sempurna.","Kadang mereka hanya membutuhkan lelaki yang tetap mau berusaha, mau belajar, mau hadir, dan mau tumbuh bersama. Bukan seseorang yang selalu punya segalanya, tetapi seseorang yang tidak berhenti mencoba.","Jangan lupa, kamu juga bagian dari keluarga yang perlu dijaga.", "Foto siluet ayah dan keluarga berjalan bersama saat senja, suasana hangat, optimistis dan penuh harapan","Emotional cinematic photograph of an Indonesian father walking hand in hand with his wife and young child during sunset, seen from behind, warm golden hour light, peaceful neighborhood setting, feeling of togetherness and hope, natural realistic photography, vertical 4:5",full-image,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,8,cta,"Untuk Semua Lelaki yang Sedang Berjuang: Tetap Kuat, Ya.","Mungkin hari ini belum sesuai harapan. Mungkin ada banyak hal yang belum selesai. Tapi terima kasih karena masih bertahan, masih berusaha, dan masih memberikan yang terbaik untuk keluarga.","Kuat-kuat untuk semua kepala keluarga di luar sana. Kalau kamu mengenal lelaki yang sedang berjuang, kirimkan postingan ini untuknya.","Closing editorial dengan tipografi kuat, latar gelap, sederhana, hangat dan emosional","Minimal cinematic editorial background, silhouette of an Indonesian man standing near a window at dawn looking toward soft sunlight, dark charcoal and warm muted tones, hopeful atmosphere, elegant understated composition, generous negative space for typography, vertical 4:5",cta-closing,#1F2933`;

    // Content-first overrides stale .txt filename
    expect(detectImportFormat(userAiCsv, 'sample.txt')).toBe('csv');

    const fencedWithIntro = `Berikut adalah script CSV carousel siap import:\n\n\`\`\`csv\n${userAiCsv}\n\`\`\``;
    expect(detectImportFormat(fencedWithIntro)).toBe('csv');

    for (const variant of [userAiCsv, fencedWithIntro]) {
      const res = importCsvText(variant);
      expect(res.errors).toHaveLength(0);
      expect(res.projects).toHaveLength(1);
      const proj = res.projects[0];
      expect(proj.project.title).toBe('Di Balik Lelaki yang Selalu Terlihat Kuat');
      expect(proj.project.platform).toBe('Instagram');
      expect(proj.slides).toHaveLength(8);

      expect(proj.slides.map((s) => s.layout)).toEqual([
        'editorial-cover',
        'big-typography',
        'image-text',
        'quote',
        'image-text',
        'numbered-list',
        'full-image',
        'cta-closing',
      ]);
      expect(proj.slides.map((s) => s.background)).toEqual([
        '#F4EFE6',
        '#FFFFFF',
        '#F8F7F4',
        '#F4EFE6',
        '#FFFFFF',
        '#F8F7F4',
        '#F4EFE6',
        '#1F2933',
      ]);

      // Slide 7 space-before-quote check
      expect(proj.slides[6].visualDirection.startsWith('Foto siluet ayah')).toBe(true);
      expect(proj.slides[6].imagePrompt.startsWith('Emotional cinematic photograph')).toBe(true);
    }
  });

  it('parses clean 6-column copy-first CSV with smart auto-layout and subheadline', () => {
    const cleanCsv = `project_title,platform,slide_number,headline,subheadline,body
"Audit Konten Mingguan",Instagram,1,"Kenapa Reach Turun Padahal Konsisten Posting?","Masalahnya sering bukan algoritma, tapi hook & struktur slide 1.",""
"Audit Konten Mingguan",Instagram,2,"3 Hal yang Harus Dicek Dulu","Mulai dari metrik retention sebelum ganti topik.","1. Hook 3 detik pertama\\n2. Slide ke-2 jembatan masalah\\n3. CTA save di slide terakhir"
"Audit Konten Mingguan",Instagram,3,"Simpan Checklist Ini Sebelum Upload","Biar tim lebih cepat review sebelum publish.","Kirim ke partner konten kamu biar nggak bingung lagi."`;

    expect(detectImportFormat(cleanCsv)).toBe('csv');
    const result = importCsvText(cleanCsv);
    expect(result.errors).toHaveLength(0);
    expect(result.projects).toHaveLength(1);

    const [deck] = result.projects;
    expect(deck.project.title).toBe('Audit Konten Mingguan');
    expect(deck.slides).toHaveLength(3);
    expect(deck.slides[0].type).toBe('cover');
    expect(deck.slides[0].layout).toBe('editorial-cover');
    expect(deck.slides[0].supportingText).toContain('hook & struktur slide 1');
    expect(deck.slides[0].body).toBe('');
    expect(deck.slides[1].type).toBe('list');
    expect(deck.slides[1].layout).toBe('numbered-list');
    expect(deck.slides[2].type).toBe('cta');
    expect(deck.slides[2].layout).toBe('cta-closing');
  });

  it('parses clean copy-first TXT using Slide 1 (Hook/Subheadline) and Slide 2+ (Headline/Sub headline/Body)', () => {
    const cleanTxt = `Slide 1
Hook : Berhenti Menebak Konten Apa yang Viral
Subheadline : Pakai struktur 3 babak ini biar audiens betah baca sampai akhir.

Slide 2
Headline : Masalah Utamanya Bukan di Desain
Sub headline : Orang berhenti menggeser karena slide awal terlalu bertele-tele.
Body : Fokuskan 1 slide untuk 1 ide utama agar pembaca langsung paham poinnya.

Slide 3
Headline : Simpan Formula Ini
Sub headline : Praktikkan di carousel berikutnya.
Body : Follow & bagikan ke teman satu tim kamu.`;

    expect(detectImportFormat(cleanTxt)).toBe('txt');
    const result = importTxtScript(cleanTxt);
    expect(result.errors).toHaveLength(0);
    expect(result.data).toBeDefined();

    const deck = result.data!;
    expect(deck.slides).toHaveLength(3);
    expect(deck.slides[0].type).toBe('cover');
    expect(deck.slides[0].headline).toBe('Berhenti Menebak Konten Apa yang Viral');
    expect(deck.slides[0].supportingText).toContain('struktur 3 babak');
    expect(deck.slides[1].headline).toBe('Masalah Utamanya Bukan di Desain');
    expect(deck.slides[1].supportingText).toContain('terlalu bertele-tele');
    expect(deck.slides[1].body).toContain('1 slide untuk 1 ide utama');
    expect(deck.slides[2].type).toBe('cta');
    expect(deck.slides[2].layout).toBe('cta-closing');
  });

  it('detects and imports CSV fenced block even when AI response starts with Slide 1 copy preview', () => {
    const aiMixedReply = `Slide 1
Hook : Kenapa Banyak Bisnis Stagnan di Tahun Kedua?
Subheadline : Biasanya bukan kurang promosi, tapi sistem kerjanya belum rapi.

Berikut versi CSV siap import untuk Carousel Studio:

\`\`\`csv
project_title,platform,slide_number,headline,subheadline,body
"Bisnis Tahun Kedua",Instagram,1,"Kenapa Banyak Bisnis Stagnan di Tahun Kedua?","Biasanya bukan kurang promosi, tapi sistem kerjanya belum rapi.",""
"Bisnis Tahun Kedua",Instagram,2,"Rapikan 3 SOP Inti Dulu","Sebelum tambah budget iklan lebih besar.","1. Follow-up leads\\n2. Checklist QC\\n3. Evaluasi mingguan"
"Bisnis Tahun Kedua",Instagram,3,"Simpan Pengingat Ini","Bagikan ke tim operasional kamu.","Komen SYSTEM kalau butuh template lanjutannya."
\`\`\``;

    expect(detectImportFormat(aiMixedReply)).toBe('csv');
    const result = importCsvText(aiMixedReply);
    expect(result.errors).toHaveLength(0);
    expect(result.projects).toHaveLength(1);
    expect(result.projects[0].slides).toHaveLength(3);
    expect(result.projects[0].slides[1].layout).toBe('numbered-list');
  });

  it('recovers unquoted commas in headline and preserves trailing extra columns in body', () => {
    const unquotedCsv = `project_title,platform,slide_number,headline,subheadline,body
"Jebakan Viralitas",Instagram,1,Stop Kejar Viral Semu,Fokus pada konversi nyata,""
"Jebakan Viralitas",Instagram,2,Jadi,masih mau minta viral besok pagi?,Mulai bangun strategi jangka panjang,tanpa drama kejar angka kosong`;

    const res = importCsvText(unquotedCsv);
    expect(res.projects).toHaveLength(1);
    const slide2 = res.projects[0].slides[1];
    expect(slide2.headline).toBe('Jadi, masih mau minta viral besok pagi?');
    expect(slide2.body).toContain('Mulai bangun strategi jangka panjang');
    expect(slide2.body).toContain('tanpa drama kejar angka kosong');
  });
});
