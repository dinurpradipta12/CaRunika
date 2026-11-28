import { saveAs } from 'file-saver';

export const SAMPLE_CSV_TEMPLATE = `project_title,platform,slide_number,headline,subheadline,body
Social Media Reporting,Instagram,1,"Reporting Bukan Sekadar Screenshot","Kenapa angka ramai belum tentu membantu keputusan tim?",""
Social Media Reporting,Instagram,2,"Mulai dari Tujuan Analisis","Setiap metrik harus terhubung ke keputusan bisnis.","Tentukan satu pertanyaan utama tim sebelum menarik angka dari dashboard."
Social Media Reporting,Instagram,3,"3 Kesalahan Reporting","Checklist singkat sebelum report dikirim.","1. Menumpuk metrik tanpa konteks\n2. Tidak membandingkan baseline\n3. Lupa rekomendasi aksi"
Social Media Reporting,Instagram,4,"Ubah Cara Anda Melaporkan Data","Simpan & Bagikan ke Tim Konten","Mulai minggu ini, tutup setiap report dengan satu keputusan yang bisa langsung dieksekusi."
`;

export const SAMPLE_TXT_TEMPLATE = `PROJECT: Social Media Reporting
PLATFORM: Instagram

Slide 1
Hook : Reporting Bukan Sekadar Screenshot
Subheadline : Memahami angka bukan berarti memahami performa.

Slide 2
Headline : Mulai dari Tujuan
Sub headline : Fokus pada insight yang bisa ditindaklanjuti
Body : Setiap metrik harus memiliki konteks dan tujuan analisis yang jelas bagi tim konten.

Slide 3
Headline : Terapkan di Laporan Berikutnya
Sub headline : Save & Share
Body : Simpan carousel ini dan bagikan ke rekan tim konten Anda minggu ini.
`;

export const SAMPLE_JSON_TEMPLATE = JSON.stringify(
  {
    project: {
      title: 'Social Media Reporting',
      platform: 'Instagram',
      aspectRatio: '4:5',
      brandId: null,
      totalSlides: 3,
    },
    slides: [
      {
        id: 'slide-001',
        type: 'cover',
        headline: 'Reporting Bukan Sekadar Screenshot',
        body: 'Memahami angka bukan berarti memahami performa.',
        supportingText: 'Geser untuk baca',
        visualDirection: 'Large editorial headline with minimal layout',
        imagePrompt: '',
        layout: 'editorial-cover',
        background: '#F8F7F4',
      },
      {
        id: 'slide-002',
        type: 'content',
        headline: 'Mulai dari Tujuan',
        body: 'Setiap metrik harus memiliki konteks dan tujuan analisis.',
        supportingText: '',
        visualDirection: 'Clean typography with numbered badge',
        imagePrompt: '',
        layout: 'editorial-content',
        background: '#FFFFFF',
      },
      {
        id: 'slide-003',
        type: 'cta',
        headline: 'Terapkan di Laporan Berikutnya',
        body: 'Simpan carousel ini sebagai referensi tim.',
        supportingText: 'Save Carousel',
        visualDirection: 'Bold closing CTA',
        imagePrompt: '',
        layout: 'cta-closing',
        background: '#1F2933',
      },
    ],
  },
  null,
  2
);

export function downloadImportTemplate(kind: 'csv' | 'txt' | 'json'): void {
  if (kind === 'csv') {
    const blob = new Blob([`\uFEFF${SAMPLE_CSV_TEMPLATE}`], { type: 'text/csv;charset=utf-8' });
    saveAs(blob, 'carousel-studio-template.csv');
  } else if (kind === 'txt') {
    const blob = new Blob([SAMPLE_TXT_TEMPLATE], { type: 'text/plain;charset=utf-8' });
    saveAs(blob, 'carousel-studio-template.txt');
  } else {
    const blob = new Blob([SAMPLE_JSON_TEMPLATE], { type: 'application/json;charset=utf-8' });
    saveAs(blob, 'carousel-studio-example.json');
  }
}
