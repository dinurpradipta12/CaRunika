import { describe, expect, it } from 'vitest';
import { applyTemplateToCanonicalSlides, BUILT_IN_TEMPLATES } from '@/constants/templates';
import {
  computeFabricLineGeometry,
  resolveFabricFontWeight,
} from '@/features/carousel-editor/canvas/fabricRenderer';
import { runQualityCheck } from '@/features/quality-checker/qualityEngine';
import { buildLayoutElements, LAYOUT_DEFINITIONS } from '@/features/templates/layoutEngine';
import { inferSmartSlideTypeAndLayout } from '@/schemas/carouselSchema';
import { validateRenderedImageDataUrl } from '@/services/export/exportEngine';
import { importCsvText } from '@/services/import/csvImporter';
import { useEditorStore } from '@/stores/useEditorStore';
import { useProjectsStore } from '@/stores/useProjectsStore';

describe('Template Layout Engine, Quality Checker & Export Validation', () => {
  it('supports all 10 modular layouts across all 12 theme styles with zero auto-generated images, aligned bullets, and 9:16 middle-lock expansion', () => {
    expect(LAYOUT_DEFINITIONS).toHaveLength(10);
    expect(BUILT_IN_TEMPLATES).toHaveLength(12);
    expect(BUILT_IN_TEMPLATES.map((t) => t.themeStyle)).toEqual([
      'monochrome-ink',
      'obsidian-swiss',
      'aura-gradient',
      'espresso-highlight',
      'editorial-ivory',
      'cobalt-blueprint',
      'terracotta-warm',
      'sage-minimal',
      'midnight-neon',
      'crimson-press',
      'minimalis-manrope',
      'soft-card-editorial',
    ]);

    for (const tpl of BUILT_IN_TEMPLATES) {
      for (const def of LAYOUT_DEFINITIONS) {
        const elements = buildLayoutElements(
          {
            headline: 'Test Headline 75%',
            body: '1. First point\n2. Second point\n3. Third point',
            supportingText: 'Supporting Badge',
            layout: def.id,
            background: tpl.palette.background,
            imagePrompt: 'Minimal desk',
            elements: [],
          },
          {
            width: 1080,
            height: 1350,
            slideIndex: 0,
            totalSlides: 5,
            palette: tpl.palette,
            headingFont: tpl.fonts.heading,
            bodyFont: tpl.fonts.body,
            themeStyle: tpl.themeStyle,
            authorName: 'Dinur',
            projectTitle: tpl.name,
          }
        );
        expect(elements.length).toBeGreaterThanOrEqual(2);
        expect(elements.filter((e) => e.type === 'image')).toHaveLength(0);
      }
    }

    // Verify aligned bullets (no diagonal stair-step) on Obsidian Swiss numbered-list
    const swissBullets = buildLayoutElements(
      {
        headline: 'Checklist Operasional',
        body: '1. Langganan Canva\n2. Internet & Listrik\n3. Riset Tren\n4. Cadangan Darurat',
        supportingText: 'Operational',
        layout: 'numbered-list',
        background: '#08080A',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 2,
        totalSlides: 10,
        palette: BUILT_IN_TEMPLATES[1].palette,
        headingFont: 'League Spartan',
        bodyFont: 'Inter',
        themeStyle: 'obsidian-swiss',
      }
    );
    const stepNodes = swissBullets.filter((el) => el.name.startsWith('Swiss Step Node'));
    expect(stepNodes).toHaveLength(4);
    expect(new Set(stepNodes.map((n) => n.x)).size).toBe(1);

    // Verify switching 4:5 -> 9:16 preserves core headline height/size & shifts center vertically
    const coreSlide = buildLayoutElements(
      {
        headline: 'Centered Core Statement',
        body: 'Top and bottom margins expand evenly on 9:16 while center objects stay anchored.',
        supportingText: 'CORE SPEC',
        layout: 'editorial-content',
        background: '#F6F2EA',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 1,
        totalSlides: 5,
        palette: BUILT_IN_TEMPLATES[4].palette,
        headingFont: 'Cormorant Garamond',
        bodyFont: 'Plus Jakarta Sans',
        themeStyle: 'editorial-ivory',
      }
    );
    const tallSlide = buildLayoutElements(
      {
        headline: 'Centered Core Statement',
        body: 'Top and bottom margins expand evenly on 9:16 while center objects stay anchored.',
        supportingText: 'CORE SPEC',
        layout: 'editorial-content',
        background: '#F6F2EA',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1920,
        slideIndex: 1,
        totalSlides: 5,
        palette: BUILT_IN_TEMPLATES[4].palette,
        headingFont: 'Cormorant Garamond',
        bodyFont: 'Plus Jakarta Sans',
        themeStyle: 'editorial-ivory',
      }
    );
    const coreHead = coreSlide.find((el) => el.role === 'headline')!;
    const tallHead = tallSlide.find((el) => el.role === 'headline')!;
    expect(tallHead.height).toBe(coreHead.height);
    expect(tallHead.y - coreHead.y).toBe(Math.round((1920 - 1350) / 2));

    // Verify Theme Eyebrow Pill and Theme Eyebrow Text stay aligned together (never torn apart by chrome logic)
    const eyebrowPill = coreSlide.find((el) => el.name === 'Theme Eyebrow Pill');
    const eyebrowText = coreSlide.find((el) => el.name === 'Theme Eyebrow Text');
    if (eyebrowPill && eyebrowText) {
      expect(eyebrowText.y).toBeGreaterThanOrEqual(eyebrowPill.y);
      expect(eyebrowText.y + eyebrowText.height).toBeLessThanOrEqual(eyebrowPill.y + eyebrowPill.height);
    }

    // Verify Minimalis Manrope renders Top Bar + Bottom Progress Track + Manrope typography
    const manropeTpl = BUILT_IN_TEMPLATES.find((t) => t.themeStyle === 'minimalis-manrope')!;
    expect(manropeTpl.fonts.heading).toBe('Manrope');
    const manropeSlide = buildLayoutElements(
      {
        headline: 'Ajakan bertindak di sini',
        body: 'Beri tahu pembaca apa yang harus dilakukan selanjutnya.',
        supportingText: 'Ikuti @dinur',
        layout: 'cta-closing',
        background: '#2B4EFF',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 4,
        totalSlides: 5,
        palette: manropeTpl.palette,
        headingFont: 'Manrope',
        bodyFont: 'Manrope',
        themeStyle: 'minimalis-manrope',
        authorName: 'Dinur',
      }
    );
    expect(manropeSlide.some((e) => e.name === 'Top Handle Bar')).toBe(true);
    expect(manropeSlide.some((e) => e.name === 'Bottom Progress Track')).toBe(true);
    expect(manropeSlide.some((e) => e.name === 'Manrope CTA Pill')).toBe(true);

    // Verify Minimalis Manrope big-typography renders highlight kicker + headline + body cleanly without dropping text
    const bigTypoManrope = buildLayoutElements(
      {
        headline: 'Kita Ini Strategist',
        supportingText: 'BUKAN DUKUN ALGORITMA',
        body: 'Konten yang bertahan lama dibangun dari riset audiens, bukan tebak-tebakan tren semalam.',
        layout: 'big-typography',
        background: '#FFFFFF',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 1,
        totalSlides: 7,
        palette: manropeTpl.palette,
        headingFont: 'Manrope',
        bodyFont: 'Manrope',
        themeStyle: 'minimalis-manrope',
        authorName: 'Dinur',
      }
    );
    expect(bigTypoManrope.some((e) => e.role === 'kicker' && 'text' in e && e.text === 'BUKAN DUKUN ALGORITMA')).toBe(true);
    expect(bigTypoManrope.some((e) => e.role === 'headline' && 'text' in e && e.text === 'Kita Ini Strategist')).toBe(true);
    expect(
      bigTypoManrope.some(
        (e) => e.role === 'body' && 'text' in e && e.text.includes('riset audiens')
      )
    ).toBe(true);

    // Verify Soft Plum Story renders 9 slides ordered Cover -> CTA with dynamic anonymized chrome & solid #5B3FD3 final step card
    const softPlumTpl = BUILT_IN_TEMPLATES.find((t) => t.themeStyle === 'soft-card-editorial')!;
    expect(softPlumTpl.slides).toHaveLength(9);
    expect(softPlumTpl.slides[0].layout).toBe('editorial-cover');
    expect(softPlumTpl.slides[8].layout).toBe('cta-closing');
    expect(softPlumTpl.palette.background).toBe('#F5F3FA');

    const softListSlide = buildLayoutElements(
      {
        headline: 'Tiga langkah membangun ritme tenang...',
        body: '1. Catat satu masalah nyata\n2. Susun alur cerita\n3. Terbitkan secara berkala',
        supportingText: 'Bukan tentang bekerja lebih keras.',
        layout: 'numbered-list',
        background: '#F5F3FA',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 6,
        totalSlides: 9,
        palette: softPlumTpl.palette,
        headingFont: 'Plus Jakarta Sans',
        bodyFont: 'Plus Jakarta Sans',
        themeStyle: 'soft-card-editorial',
        authorName: 'Studio Rapi',
        projectTitle: 'Sistem Konten Tenang',
      }
    );
    const stepCard1 = softListSlide.find((e) => e.name === 'List Step Card 1');
    const stepCard3 = softListSlide.find((e) => e.name === 'List Step Card 3');
    expect(stepCard1 && 'fill' in stepCard1 ? stepCard1.fill : '').toBe('#FFFFFF');
    expect(stepCard3 && 'fill' in stepCard3 ? stepCard3.fill : '').toBe('#5B3FD3');
    expect(softListSlide.some((e) => e.name === 'Top Counter' && 'text' in e && e.text === '07 / 09')).toBe(true);
    expect(softListSlide.some((e) => e.name === 'Top Header Hashtag' && 'text' in e && e.text === '#SistemKontenTenang')).toBe(true);

    // Inline numbered lists ("1. ... 2. ... 3. ...") auto-classify as numbered-list and format left-aligned per line
    const inlineBody =
      '1. Kurangi kebiasaan overthinking. 2. Berhenti jadi people pleaser. 3. Mulai investasi ke hobi.';
    const inferred = inferSmartSlideTypeAndLayout(2, 6, 'Checklist Ketenangan', '', inlineBody);
    expect(inferred.layout).toBe('numbered-list');

    const forcedEditorial = buildLayoutElements(
      {
        headline: 'Checklist Ketenangan',
        body: inlineBody,
        supportingText: 'Tiga hal yang wajib kamu jaga.',
        layout: 'editorial-content',
        background: '#B84A27',
        imagePrompt: '',
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 2,
        totalSlides: 6,
        palette: BUILT_IN_TEMPLATES[6].palette,
        headingFont: 'Fraunces',
        bodyFont: 'DM Sans',
        themeStyle: 'terracotta-warm',
      }
    );
    const bodyEl = forcedEditorial.find((e) => e.role === 'body');
    expect(bodyEl?.type).toBe('paragraph');
    if (bodyEl?.type === 'paragraph') {
      expect(bodyEl.textAlign).toBe('left');
      expect(bodyEl.text).toContain('\n2. ');
      expect(bodyEl.text).toContain('\n3. ');
    }

    // Preserves manually uploaded user photo when explicitly present on image-text / full-image
    const manualImageElements = buildLayoutElements(
      {
        headline: 'Manual Photo Frame',
        body: 'User added a real photograph manually.',
        supportingText: 'Photo note',
        layout: 'image-text',
        background: '#08080A',
        imagePrompt: '',
        elements: [
          {
            id: 'manual-img',
            type: 'image',
            name: 'User Upload',
            role: 'media',
            src: 'data:image/png;base64,' + 'A'.repeat(64),
            x: 84,
            y: 84,
            width: 912,
            height: 480,
            rotation: 0,
            opacity: 1,
            zIndex: 6,
            locked: false,
            hidden: false,
            fit: 'cover',
            borderRadius: 16,
          },
        ],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 1,
        totalSlides: 5,
        palette: BUILT_IN_TEMPLATES[1].palette,
        headingFont: 'League Spartan',
        bodyFont: 'Inter',
        themeStyle: 'obsidian-swiss',
      }
    );
    expect(manualImageElements.filter((e) => e.type === 'image' && e.role === 'media')).toHaveLength(1);
  });

  it('flags low contrast and missing CTA in quality checker', async () => {
    const project = await useProjectsStore.getState().createBlankProject({
      title: 'Quality Audit Test',
      slideCount: 3,
    });
    // Force poor contrast and remove CTA type on last slide
    project.slides[0].background = '#FFFFFF';
    project.slides[0].elements = project.slides[0].elements.map((el) =>
      el.role === 'headline' ? { ...el, color: '#F5F5F5' } : el
    );
    project.slides[2].type = 'content';
    project.slides[2].layout = 'editorial-content';
    project.slides[2].headline = 'Last Informational Slide';
    project.slides[2].body = 'No action requested';
    project.slides[2].supportingText = '';

    const report = runQualityCheck(project);
    expect(report.status).toBe('Critical Issue');
    expect(report.issues.some((i) => i.fixType === 'improve-contrast')).toBe(true);
    expect(report.issues.some((i) => i.fixType === 'add-cta-slide')).toBe(true);
  });

  it('validates exported image payloads cleanly', () => {
    expect(validateRenderedImageDataUrl('', 'png')).toBe(false);
    expect(validateRenderedImageDataUrl('data:image/png;base64,' + 'A'.repeat(120), 'png')).toBe(true);
    expect(validateRenderedImageDataUrl('data:image/jpeg;base64,' + 'B'.repeat(120), 'jpg')).toBe(true);
    expect(validateRenderedImageDataUrl('data:image/png;base64,' + 'A'.repeat(120), 'jpg')).toBe(false);
  });

  it('auto-layouts imported 8-slide Indonesian AI CSV cleanly with zero critical, overflow, or bounds issues', async () => {
    const userAiCsv = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,1,cover,"Lelaki Juga Bisa Lelah. Tapi Sering Kali, Dia Tidak Punya Pilihan Untuk Berhenti.","Ada banyak hal yang harus dipikirkan, banyak tanggung jawab yang harus diselesaikan, dan banyak perasaan yang akhirnya hanya disimpan sendiri.","Untuk setiap lelaki yang sedang berjuang diam-diam.","Emotional editorial photography, sosok lelaki duduk sendiri membelakangi kamera, suasana rumah yang tenang, cinematic dan understated","A cinematic editorial photograph of an Indonesian man in his early 30s sitting alone at the edge of his bed, back facing the camera, dim morning light entering through a window, modest contemporary home, introspective atmosphere, muted neutral tones, realistic photography, vertical 4:5 composition",editorial-cover,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,2,content,"Sejak Kapan Lelaki Harus Selalu Kuat?","Seolah-olah menjadi lelaki berarti harus selalu punya jawaban. Harus tahu jalan keluar. Harus bisa diandalkan. Tidak boleh terlihat bingung, apalagi mengeluh.","Padahal, lelaki juga manusia. Bukan mesin yang selalu bisa bekerja tanpa istirahat.","Editorial typography dengan kalimat utama berukuran besar dan ruang kosong yang luas",,big-typography,#FFFFFF
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,3,content,"Ada Tagihan yang Tidak Bisa Menunggu.","Ada kebutuhan rumah yang harus dipenuhi. Ada anak yang perlu diperhatikan. Ada pasangan yang juga punya harapan. Ada masa depan keluarga yang terus dipikirkan.","Bahkan ketika dirinya sendiri sedang tidak baik-baik saja.","Visual keseharian lelaki menghitung pengeluaran rumah tangga di meja makan pada malam hari","Realistic documentary style photograph of an Indonesian father sitting at a dining table late at night, reviewing household bills and expenses with a calculator and notebook, warm dim home lighting, tired but focused expression, authentic middle-class family home, cinematic editorial photography, vertical 4:5",image-text,#F8F7F4
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,4,quote,"Yang Paling Melelahkan Kadang Bukan Pekerjaannya.","Tapi perasaan bahwa semuanya harus bisa dia tanggung sendiri. Tidak boleh gagal. Tidak boleh mengecewakan. Tidak boleh terlihat rapuh.","Karena ada orang-orang yang menggantungkan harapan kepadanya.","Quote editorial dengan tipografi dominan, penekanan pada kalimat tentang menanggung semuanya sendiri",,quote,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,5,content,"Tapi Siapa yang Bertanya, 'Kamu Baik-Baik Saja?'","Kadang lelaki pulang ke rumah dengan kepala penuh masalah, tetapi tetap berusaha tersenyum. Tetap bercanda dengan anak. Tetap menemani pasangan. Seolah hari itu tidak terjadi apa-apa.","Bukan karena tidak punya beban. Mungkin hanya belum tahu harus bercerita kepada siapa.","Foto candid seorang ayah bermain bersama anak di ruang keluarga, kontras antara kehangatan keluarga dan kelelahan yang tersembunyi","Authentic cinematic photograph of an Indonesian father playing gently with his toddler in a modest living room after work, subtle tiredness in his face but genuine affection, warm natural lighting, intimate documentary photography, realistic family moment, vertical 4:5",image-text,#FFFFFF
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,6,content,"Ingat, Kuat Bukan Berarti Harus Memendam Semuanya.","Kamu boleh lelah. Boleh bingung. Boleh merasa gagal. Boleh mengambil waktu untuk beristirahat. Dan tidak ada salahnya meminta bantuan ketika memang sudah tidak sanggup sendirian.","Menjadi kepala keluarga bukan berarti harus menjadi manusia tanpa batas.","Minimal editorial layout dengan tiga frasa pendek yang ditonjolkan: boleh lelah, boleh bercerita, boleh meminta bantuan",,numbered-list,#F8F7F4
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,7,content,"Keluarga Tidak Selalu Membutuhkan Lelaki yang Sempurna.","Kadang mereka hanya membutuhkan lelaki yang tetap mau berusaha, mau belajar, mau hadir, dan mau tumbuh bersama. Bukan seseorang yang selalu punya segalanya, tetapi seseorang yang tidak berhenti mencoba.","Jangan lupa, kamu juga bagian dari keluarga yang perlu dijaga.", "Foto siluet ayah dan keluarga berjalan bersama saat senja, suasana hangat, optimistis dan penuh harapan","Emotional cinematic photograph of an Indonesian father walking hand in hand with his wife and young child during sunset, seen from behind, warm golden hour light, peaceful neighborhood setting, feeling of togetherness and hope, natural realistic photography, vertical 4:5",full-image,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,8,cta,"Untuk Semua Lelaki yang Sedang Berjuang: Tetap Kuat, Ya.","Mungkin hari ini belum sesuai harapan. Mungkin ada banyak hal yang belum selesai. Tapi terima kasih karena masih bertahan, masih berusaha, dan masih memberikan yang terbaik untuk keluarga.","Kuat-kuat untuk semua kepala keluarga di luar sana. Kalau kamu mengenal lelaki yang sedang berjuang, kirimkan postingan ini untuknya.","Closing editorial dengan tipografi kuat, latar gelap, sederhana, hangat dan emosional","Minimal cinematic editorial background, silhouette of an Indonesian man standing near a window at dawn looking toward soft sunlight, dark charcoal and warm muted tones, hopeful atmosphere, elegant understated composition, generous negative space for typography, vertical 4:5",cta-closing,#1F2933`;

    const parsed = importCsvText(userAiCsv);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.projects).toHaveLength(1);

    for (const tpl of BUILT_IN_TEMPLATES) {
      const project = await useProjectsStore.getState().createFromCanonical(parsed.projects[0], {
        template: tpl,
        applyThemePalette: true,
      });

      expect(project.themeStyle).toBe(tpl.themeStyle);
      expect(project.slides).toHaveLength(8);
      for (const slide of project.slides) {
        expect(slide.elements.filter((e) => e.type === 'image')).toHaveLength(0);
      }

      const listItems = project.slides[5].elements.filter(
        (el) => el.type === 'paragraph' && el.name.startsWith('List Item ')
      );
      expect(listItems.length).toBeGreaterThanOrEqual(3);

      // Verify theme-distinct layout signatures
      if (tpl.themeStyle === 'monochrome-ink') {
        expect(project.slides[0].background).toBe('#F7F7F5');
        expect(project.slides[1].background).toBe('#141414');
        expect(project.slides[0].elements.some((el) => el.name === 'Monochrome Subtitle Strip')).toBe(true);
      } else if (tpl.themeStyle === 'obsidian-swiss') {
        expect(project.slides[5].elements.some((el) => el.name.startsWith('Swiss Step Node'))).toBe(true);
        expect(project.slides[2].elements.some((el) => el.name === 'Swiss Floating Sub-Head')).toBe(true);
      } else if (tpl.themeStyle === 'aura-gradient') {
        expect(project.slides[0].backgroundGradientStops?.length).toBeGreaterThanOrEqual(4);
        expect(project.slides[5].elements.some((el) => el.name.startsWith('Aura Grid Card'))).toBe(true);
      } else if (tpl.themeStyle === 'espresso-highlight') {
        expect(project.slides[0].elements.some((el) => el.name === 'Headline Highlight Pill')).toBe(true);
        expect(project.slides[5].elements.some((el) => el.name.startsWith('Espresso Step Card'))).toBe(true);
      }

      const report = runQualityCheck(project);
      expect(report.issues.filter((i) => i.severity === 'Critical Issue')).toEqual([]);
      expect(report.issues.filter((i) => i.id.startsWith('q-overflow-'))).toEqual([]);
      expect(report.issues.filter((i) => i.id.startsWith('q-oob-'))).toEqual([]);
    }

    const preserveCsvProject = await useProjectsStore
      .getState()
      .createFromCanonical(parsed.projects[0], {
        template: BUILT_IN_TEMPLATES[1],
        applyThemePalette: false,
      });
    expect(preserveCsvProject.slides[0].background).toBe('#F4EFE6');
  });

  it('syncs deck-wide footer branding (left/center/right) and brand logo across all 8 slides & all 4 themes cleanly', async () => {
    const sampleCsv = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
Branding Test,Instagram,1,cover,Build Clear Visual Authority,Structure your carousel narrative cleanly.,Read more,,,editorial-cover,#FFFFFF
Branding Test,Instagram,2,content,Keep One Idea Per Slide,Readers finish faster when cognitive load is low.,Step 01,,,editorial-content,#FFFFFF
Branding Test,Instagram,3,cta,Share This Framework,Save this deck for your next launch.,Save & Share,,,cta-closing,#111111`;

    const parsed = importCsvText(sampleCsv);
    const dummyLogo = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#111111"/></svg>');

    for (const tpl of BUILT_IN_TEMPLATES) {
      for (const footerAlign of ['left', 'center', 'right'] as const) {
        const placement = footerAlign === 'center' ? 'footer' : footerAlign === 'right' ? 'top-center' : 'top-right';
        const proj = await useProjectsStore.getState().createFromCanonical(parsed.projects[0], {
          template: tpl,
          applyThemePalette: true,
          deckBranding: {
            footerText: '@dinur.studio • Editorial Lab',
            footerAlign,
            logoDataUrl: dummyLogo,
            logoWidth: 120,
            logoHeight: 40,
            logoPlacement: placement,
          },
        });

        for (const slide of proj.slides) {
          const footerEl = slide.elements.find((el) => el.name === 'Footer Branding Text');
          expect(footerEl).toBeDefined();
          expect(footerEl?.type).toBe('text');
          if (footerEl?.type === 'text') {
            expect(footerEl.text).toBe('@dinur.studio • Editorial Lab');
            if (footerAlign === 'right') {
              expect(footerEl.textAlign).toBe('right');
            }
          }
          const logoEls = slide.elements.filter((el) => el.type === 'logo');
          expect(logoEls).toHaveLength(1);
          expect(slide.elements.filter((el) => el.type === 'image')).toHaveLength(0);
        }

        const report = runQualityCheck(proj);
        expect(report.issues.filter((i) => i.severity === 'Critical Issue')).toEqual([]);
        expect(report.issues.filter((i) => i.id.startsWith('q-overflow-'))).toEqual([]);
        expect(report.issues.filter((i) => i.id.startsWith('q-oob-'))).toEqual([]);
      }
    }
  });

  it('aligns 6-column AI CSV slides to each selected template layout cadence across Live Preview, Deck Creation, and Theme Switching', async () => {
    const aiSixColCsv = `project_title,platform,slide_number,headline,subheadline,body
"Audit Sistem Konten",Instagram,1,"Konten Rapi Bukan Kebetulan","Mulai dari struktur",""
"Audit Sistem Konten",Instagram,2,"Mulai dari Satu Tesis","","Kebanyakan kreator mencampur tiga topik berbeda dalam satu deck sehingga pembaca cepat lupa inti pesannya."
"Audit Sistem Konten",Instagram,3,"Bandingkan Polanya","","Tanpa struktur, pesan melebar ke mana-mana.\nDengan struktur yang jelas, setiap slide mengantar ke kesimpulan berikutnya."
"Audit Sistem Konten",Instagram,4,"Checklist 3 Langkah","","Tulis satu masalah utama.\nKurangi jargon teknis.\nTambahkan ajakan aksi spesifik."
"Audit Sistem Konten",Instagram,5,"Simpan Untuk Proyek Berikutnya","Swipe & Save","Terapkan urutan ini sebelum menulis deck minggu depan."`;

    const parsed = importCsvText(aiSixColCsv);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.projects[0].slides.every((s) => !s.layoutLocked)).toBe(true);

    const targets = ['monochrome-ink', 'obsidian-swiss', 'aura-gradient', 'espresso-highlight'] as const;
    for (const style of targets) {
      const tpl = BUILT_IN_TEMPLATES.find((t) => t.themeStyle === style)!;
      const expectedLayouts = tpl.slides.map((s) => s.layout);

      const previewSlides = applyTemplateToCanonicalSlides(parsed.projects[0].slides, tpl, {
        applyThemePalette: true,
      });
      expect(previewSlides.map((s) => s.layout)).toEqual(expectedLayouts);

      const deck = await useProjectsStore.getState().createFromCanonical(parsed.projects[0], {
        template: tpl,
        applyThemePalette: true,
      });
      expect(deck.slides.map((s) => s.layout)).toEqual(expectedLayouts);
    }

    // Switching theme in Editor/Stage updates unlocked deck layouts to the newly selected template
    const monoTpl = BUILT_IN_TEMPLATES.find((t) => t.themeStyle === 'monochrome-ink')!;
    const swissTpl = BUILT_IN_TEMPLATES.find((t) => t.themeStyle === 'obsidian-swiss')!;
    const monoDeck = await useProjectsStore.getState().createFromCanonical(parsed.projects[0], {
      template: monoTpl,
      applyThemePalette: true,
    });
    useEditorStore.getState().setProjectSession(monoDeck);
    useEditorStore.getState().applyTemplateStyleToDeck(swissTpl);
    const switched = useEditorStore.getState().project!;
    expect(switched.themeStyle).toBe('obsidian-swiss');
    expect(switched.slides.map((s) => s.layout)).toEqual(swissTpl.slides.map((s) => s.layout));

    // Explicit layoutLocked override is preserved even when applying a template
    const lockedPayload = {
      ...parsed.projects[0],
      slides: parsed.projects[0].slides.map((s, idx) =>
        idx === 1 ? { ...s, layout: 'statistics' as const, layoutLocked: true } : s
      ),
    };
    const previewLocked = applyTemplateToCanonicalSlides(lockedPayload.slides, monoTpl, {
      applyThemePalette: true,
    });
    expect(previewLocked[1].layout).toBe('statistics');
  });

  it('preserves template fonts & palette during createFromCanonical when brand is active and normalizes display weights/vertical dividers in Fabric', async () => {
    const sampleCsv = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
Font Parity Test,Instagram,1,cover,HOOK UTAMA BERAT,Penjelasan singkat di sini.,Slide 1,,,editorial-cover,#FFFFFF
Font Parity Test,Instagram,2,content,Langkah Praktis,Isi konten slide kedua.,Subtext,,,editorial-content,#FFFFFF
Font Parity Test,Instagram,3,cta,Simpan & Bagikan,Coba sekarang juga.,Follow,,,cta-closing,#111111`;

    const parsed = importCsvText(sampleCsv);
    const midnightNeon = BUILT_IN_TEMPLATES.find((t) => t.id === 'tpl-midnight-neon')!;

    const customBrand = {
      id: 'brand_test_1',
      ownerId: 'owner_test',
      name: 'Brand Override Test',
      primaryColor: '#223344',
      secondaryColor: '#FFEEAA',
      accentColor: '#FF0066',
      headingFont: 'Playfair Display',
      bodyFont: 'DM Sans',
      defaultAspectRatio: '4:5' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const projectWithTheme = await useProjectsStore.getState().createFromCanonical(parsed.projects[0], {
      brand: customBrand,
      template: midnightNeon,
      applyThemePalette: true,
    });

    const headlineEl = projectWithTheme.slides[0].elements.find((e) => e.role === 'headline');
    const bodyEl = projectWithTheme.slides[0].elements.find((e) => e.role === 'body');
    expect(headlineEl?.type === 'heading' || headlineEl?.type === 'text' ? headlineEl.fontFamily : '').toBe(
      midnightNeon.fonts.heading
    );
    expect(bodyEl?.type === 'paragraph' || bodyEl?.type === 'text' ? bodyEl.fontFamily : '').toBe(
      midnightNeon.fonts.body
    );
    expect(projectWithTheme.slides[0].background).toBe(midnightNeon.palette.background);

    // Explicit opt-out of theme palette allows brand palette while retaining template fonts
    const projectWithBrandPalette = await useProjectsStore.getState().createFromCanonical(parsed.projects[0], {
      brand: customBrand,
      template: midnightNeon,
      applyThemePalette: false,
    });
    const headBrandPal = projectWithBrandPalette.slides[0].elements.find((e) => e.role === 'headline');
    expect(headBrandPal?.type === 'heading' || headBrandPal?.type === 'text' ? headBrandPal.fontFamily : '').toBe(
      midnightNeon.fonts.heading
    );

    // Single-weight display fonts clamp to '400' so Canvas 2D never synthesizes faux-bold distortion
    expect(resolveFabricFontWeight('Bebas Neue', 800)).toBe('400');
    expect(resolveFabricFontWeight('Abril Fatface', '700')).toBe('400');
    expect(resolveFabricFontWeight('Instrument Serif', 700)).toBe('400');
    expect(resolveFabricFontWeight('Montserrat', 800)).toBe('800');
    expect(resolveFabricFontWeight('Plus Jakarta Sans', 600)).toBe('600');

    // Vertical divider shapes map to vertical Fabric Line geometry [0, 0, 0, height]
    const verticalGeom = computeFabricLineGeometry({
      x: 540,
      y: 220,
      width: 1.5,
      height: 400,
      fill: '#111111',
      strokeWidth: 0,
    });
    expect(verticalGeom.coords).toEqual([0, 0, 0, 400]);
    expect(verticalGeom.strokeWidth).toBe(1.5);

    const horizontalGeom = computeFabricLineGeometry({
      x: 84,
      y: 300,
      width: 912,
      height: 2,
      fill: '#111111',
      strokeWidth: 0,
    });
    expect(horizontalGeom.coords).toEqual([0, 0, 912, 0]);
    expect(horizontalGeom.strokeWidth).toBe(2);
  });
});
