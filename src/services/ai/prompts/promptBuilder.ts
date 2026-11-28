import type { AIProjectMetaInput } from '@/types/ai';

export type PromptOutputFormat = 'csv' | 'batch-csv' | 'txt' | 'json';
export type PromptInteractionMode = 'interactive-brief' | 'direct';

export const CANONICAL_JSON_SCHEMA_TEXT = `{
  "project": {
    "title": "string",
    "platform": "Instagram | LinkedIn | TikTok",
    "aspectRatio": "4:5 | 1:1 | 9:16",
    "brandId": null,
    "totalSlides": 6
  },
  "slides": [
    {
      "id": "slide-001",
      "type": "cover | content | list | quote | comparison | stats | image-text | full-image | cta",
      "headline": "Short high-impact slide title (3-10 words)",
      "body": "Deep, well-contextualized slide body copy (3-5 clear sentences, ~45-85 words explaining the why, real-world context, and concrete examples — avoid overly brief 1-liners on explanation slides)",
      "supportingText": "Optional eyebrow, kicker, or CTA badge",
      "visualDirection": "Actionable visual and composition instruction",
      "imagePrompt": "Optional image prompt if visual photo/illustration helps",
      "layout": "editorial-cover | editorial-content | big-typography | numbered-list | quote | comparison | statistics | image-text | full-image | cta-closing",
      "background": "#FFFFFF"
    }
  ]
}`;

const CLEAN_COPY_PREVIEW_TEMPLATE = `Slide 1
Hook : <Kalimat pembuka kuat yang memancing rasa penasaran / berhenti scroll>
Subheadline : <Kalimat pengantar singkat yang memperjelas konteks hook>

Slide 2 (dan slide isi berikutnya)
Headline : <Judul inti slide yang ringkas dan tajam>
Sub headline : <Kalimat jembatan atau subjudul singkat penegas>
Body : <Penjelasan mendalam 3-5 kalimat (~45-85 kata) yang memperjelas alasan, konteks nyata, atau daftar bernomor 1. ...\\n2. ...; pada slide terakhir berisi ajakan CTA>`;

export function getFormatRulesText(format: PromptOutputFormat): string {
  if (format === 'csv') {
    return [
      `STRUKTUR COPY & OUTPUT FORMAT (CLEAN CSV FOR CAROUSEL STUDIO)`,
      `Fokus 100% pada kualitas copywriting — tema visual, warna, layout slide, font, logo, dan foto akan disesuaikan langsung di Carousel Studio.`,
      ``,
      `1) Tampilkan dulu PREVIEW COPY per slide dengan format rapi seperti berikut agar mudah dibaca & direvisi:`,
      CLEAN_COPY_PREVIEW_TEMPLATE,
      ``,
      `2) Tepat di bawahnya, berikan CSV siap import di dalam SATU \`\`\`csv code block dengan 6 kolom berikut secara berurutan:`,
      `project_title,platform,slide_number,headline,subheadline,body`,
      ``,
      `ATURAN CSV:`,
      `- Slide 1: isi \`headline\` dengan Hook, \`subheadline\` dengan Subheadline, dan kosongkan \`body\` (tulis \`""\` atau biarkan kosong setelah koma).`,
      `- Slide 2..N: isi \`headline\` dengan Headline, \`subheadline\` dengan Sub headline, dan \`body\` dengan Body.`,
      `- Gunakan variasi isi agar layout otomatis di aplikasi bervariasi (misalnya slide daftar dengan \`1. ...\\n2. ...\`, slide perbandingan dengan kata \`vs\`, atau slide data dengan angka/persen).`,
      `- Setiap baris WAJIB berisi 6 kolom dipisahkan koma, dan bungkus teks yang mengandung koma, tanda kutip, atau baris baru dengan tanda kutip ganda \`""\`.`,
      `- \`slide_number\` berurutan mulai dari 1.`,
      ``,
      `Contoh baris CSV:`,
      `project_title,platform,slide_number,headline,subheadline,body`,
      `Reporting Strategis,Instagram,1,"Reporting Bukan Sekadar Screenshot","Kenapa angka ramai belum tentu membantu keputusan tim?",""`,
      `Reporting Strategis,Instagram,2,"Mulai dari Tujuan Analisis","Setiap metrik harus terhubung ke keputusan nyata.","Tentukan 1 pertanyaan bisnis utama sebelum menarik data dari dashboard."`,
      `Reporting Strategis,Instagram,3,"3 Hal Wajib Ada di Laporan","Checklist ringkas sebelum kirim report bulanan.","1. Konteks target awal\\n2. Penyebab kenaikan atau penurunan\\n3. Rekomendasi aksi minggu depan"`,
      `Reporting Strategis,Instagram,4,"Ubah Cara Anda Melaporkan Data","Simpan & Bagikan ke Tim Konten","Mulai minggu ini, tutup setiap report dengan satu keputusan yang bisa langsung dieksekusi."`,
    ].join('\n');
  }

  if (format === 'batch-csv') {
    return [
      `OUTPUT FORMAT REQUIREMENT (CLEAN BATCH CSV FOR CAROUSEL STUDIO)`,
      `Fokus pada copywriting terbaik (tema, layout, dan warna akan diatur langsung di aplikasi).`,
      `Berikan SATU \`\`\`csv code block berisi SEMUA project carousel sekaligus dengan header 6 kolom berikut:`,
      `project_title,platform,slide_number,headline,subheadline,body`,
      ``,
      `ATURAN BATCH CSV:`,
      `- Bedakan setiap carousel dengan \`project_title\` yang unik (setiap carousel mulai \`slide_number\` dari 1).`,
      `- Slide 1 mengisi \`headline\` (Hook), \`subheadline\` (Subheadline), dan \`body\` kosong \`""\`.`,
      `- Slide 2..N mengisi \`headline\` (Headline), \`subheadline\` (Sub headline), dan \`body\` (Body/CTA).`,
      `- Setiap baris WAJIB memiliki 6 kolom; bungkus nilai yang memakai koma/kutip/baris baru dengan \`""\`.`,
    ].join('\n');
  }

  if (format === 'txt') {
    return [
      `OUTPUT FORMAT REQUIREMENT (CLEAN COPY SCRIPT FOR CAROUSEL STUDIO)`,
      `Fokus 100% pada copywriting — tema desain, layout slide, font, warna, dan foto akan disesuaikan langsung di Carousel Studio.`,
      `Berikan script di dalam SATU \`\`\`text code block mengikuti format persis di bawah ini:`,
      ``,
      `PROJECT: <Judul Carousel>`,
      `PLATFORM: Instagram`,
      ``,
      `Slide 1`,
      `Hook : <Kalimat pembuka kuat yang membuat audiens berhenti scroll>`,
      `Subheadline : <Kalimat pengantar singkat yang memperjelas konteks>`,
      ``,
      `Slide 2`,
      `Headline : <Judul inti slide>`,
      `Sub headline : <Subjudul atau kalimat penegas singkat>`,
      `Body : <Penjelasan mendalam 3-5 kalimat (~45-85 kata) agar konteks, alasan, dan contohnya jelas>`,
      ``,
      `Slide 3`,
      `Headline : <Judul slide penutup / CTA>`,
      `Sub headline : <Teks tombol atau kalimat ajakan singkat>`,
      `Body : <Penutup singkat berisi CTA Save / Share / Comment / DM>`,
    ].join('\n');
  }

  return [
    `OUTPUT FORMAT REQUIREMENT (STRICT JSON FOR CAROUSEL STUDIO)`,
    `Return ONLY valid JSON inside ONE \`\`\`json code block matching this exact Carousel Studio canonical schema (no prose outside the JSON block):`,
    '```json',
    CANONICAL_JSON_SCHEMA_TEXT,
    '```',
  ].join('\n');
}

export function buildCarouselPromptText(input: AIProjectMetaInput): string {
  const count = input.slideCount || 6;
  const langLabel =
    input.language === 'en' ? 'English' : 'Bahasa Indonesia (natural, crisp editorial tone)';
  return [
    `Create a high-retention ${count}-slide social media carousel script.`,
    ``,
    `CONTEXT`,
    `- Topic: ${input.topic || 'Content Strategy'}`,
    `- Target Audience: ${input.audience || 'Creators, founders, and marketers'}`,
    `- Objective: ${input.objective || 'Educate, earn saves, and drive meaningful discussion'}`,
    `- Platform: ${input.platform || 'Instagram'}`,
    `- Niche: ${input.niche || 'Digital Marketing & Creator Economy'}`,
    `- Tone of Voice: ${input.tone || 'Minimalist editorial, authoritative yet conversational'}`,
    `- Content Angle: ${input.angle || 'Problem-Solution & Actionable Playbook'}`,
    `- Visual Style: ${input.visualStyle || 'Editorial Minimalist with generous whitespace'}`,
    `- CTA Type: ${input.ctaType || 'Save & Share with Team'}`,
    `- Language: ${langLabel}`,
    ``,
    `CONTENT RULES`,
    `1. Slide 1 must use a compelling Hook + Subheadline that sparks curiosity without clickbait.`,
    `2. Slide 2 onwards must vary copywriter pacing: use deep, contextual Body copy (3-5 sentences, ~45-85 words explaining the why and concrete examples) on core insight slides, instead of overly brief summaries.`,
    `3. Keep each slide focused on ONE clear idea: headlines <= 10 words, body 45-85 words with clear context.`,
    `4. End with a clear CTA closing slide matching "${input.ctaType || 'Save & Share'}".`,
  ].join('\n');
}

export function buildCompleteInstructionText(input: AIProjectMetaInput): string {
  return [buildCarouselPromptText(input), ``, getFormatRulesText('json')].join('\n');
}

export function buildInteractivePromptText(
  format: PromptOutputFormat,
  language: 'id' | 'en' = 'id'
): string {
  const formatRules = getFormatRulesText(format);
  const formatName =
    format === 'batch-csv'
      ? 'Batch CSV (banyak carousel dalam 1 CSV)'
      : format.toUpperCase();

  if (language === 'en') {
    return [
      `Act as a Senior Social Media Strategist & Carousel Scriptwriter.`,
      `I want to create carousel script content that will be imported directly into Carousel Studio (${formatName} format), where layout & visual theme will be customized separately inside the app.`,
      ``,
      `IMPORTANT INSTRUCTION — ASK FIRST BEFORE WRITING:`,
      `DO NOT generate the final script or ${formatName} output yet.`,
      `In your first reply, ask me these questions clearly and concisely so the script fits my brief:`,
      `1. Content Topic: What specific topic do you want to turn into a carousel?${format === 'batch-csv' ? ' (And how many carousel topics for this batch?)' : ''}`,
      `2. Content Pillar: Which content pillar does this belong to? (e.g., Education, Authority/Insight, Storytelling, Opinion/Contrarian, Case Study, Soft-Selling)`,
      `3. Content Value: What core takeaway, insight, or transformation must the reader gain after swiping all slides?`,
      `4. Target Audience: Who is reading this and what main pain point or context do they face?`,
      `5. Delivery Style & Tone: How should the content be delivered? (e.g., calm editorial, friendly conversational, bold & direct, analytical/data-driven, storytelling)`,
      `6. Content Goal & CTA: What is the primary objective (Saves, Shares, Comments, Follows, Leads) and closing CTA?`,
      `7. Platform & Slide Count: Which platform (Instagram / LinkedIn / TikTok) and how many slides (e.g., 5–8 slides)?`,
      ``,
      `Wait for my answers before drafting.`,
      `Once I answer, write high-retention copy with a clean Hook/Subheadline structure on Slide 1 and Headline/Sub headline/Body on Slide 2..N strictly following the format below so I can import it cleanly into Carousel Studio:`,
      ``,
      formatRules,
    ].join('\n');
  }

  return [
    `Bertindaklah sebagai Senior Content Strategist & Carousel Scriptwriter profesional.`,
    `Saya ingin membuat script konten carousel dengan format copywriting yang bersih agar bisa langsung di-import ke aplikasi Carousel Studio (${formatName}), lalu desain/layout-nya saya sesuaikan di dalam aplikasi.`,
    ``,
    `ATURAN WAJIB — TANYAKAN BRIEF TERLEBIH DAHULU:`,
    `JANGAN langsung membuat script atau output ${formatName} di respons pertama.`,
    `Tanyakan terlebih dahulu kepada saya poin-poin berikut dengan rapi dan ringkas:`,
    `1. Topik Konten: Topik apa yang ingin dibuatkan script carousel-nya?${format === 'batch-csv' ? ' (Dan berapa topik carousel yang ingin dibuat sekaligus dalam batch ini?)' : ''}`,
    `2. Content Pillar: Konten ini masuk ke pillar apa? (misalnya: Edukasi, Authority/Insight, Storytelling, Opini/Contrarian, Studi Kasus, atau Soft-Selling)`,
    `3. Content Value: Value, pelajaran, atau manfaat inti apa yang wajib didapatkan audiens setelah membaca sampai slide terakhir?`,
    `4. Target Audiens & Masalahnya: Siapa target pembacanya dan problem/konteks apa yang paling relevan bagi mereka?`,
    `5. Pembawaan Konten (Tone & Gaya Bahasa): Bagaimana kontennya ingin dibawakan? (misalnya: editorial tenang & rapi, santai conversational, tegas & to-the-point, berbasis data, atau bercerita)`,
    `6. Tujuan Konten & CTA: Apa tujuan utama konten ini (Save, Share, Komentar, Follow, atau Leads/DM) dan ajakan aksi (CTA) apa yang diinginkan di slide penutup?`,
    `7. Platform & Jumlah Slide: Konten ditujukan untuk platform apa (Instagram / LinkedIn / TikTok) dan sekitar berapa slide?`,
    ``,
    `Tunggu jawaban saya terlebih dahulu.`,
    `Setelah saya menjawab brief di atas, susun copy script yang kuat (Slide 1: Hook + Subheadline; Slide 2 dst: Headline + Sub headline + Body; satu ide inti per slide, tidak bertele-tele), lalu ikuti aturan output di bawah ini secara STRICT agar bisa langsung saya paste ke Carousel Studio:`,
    ``,
    formatRules,
  ].join('\n');
}

export function buildPromptByOptions(options: {
  format: PromptOutputFormat;
  mode: PromptInteractionMode;
  input: AIProjectMetaInput;
}): string {
  if (options.mode === 'interactive-brief') {
    return buildInteractivePromptText(options.format, options.input.language || 'id');
  }
  return [buildCarouselPromptText(options.input), ``, getFormatRulesText(options.format)].join('\n');
}
