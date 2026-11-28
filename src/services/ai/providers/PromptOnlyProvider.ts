import type {
  AIAngleResult,
  AIEvaluationMetric,
  AIEvaluationReport,
  AIHookResult,
  AIIdeaResult,
  AIProjectMetaInput,
  AIStorylineStep,
  CanonicalCarouselPayload,
  CanonicalSlideInput,
  RewriteStyle,
  VisualDirectionPlan,
} from '@/types/ai';
import type { LayoutId, SlideType } from '@/types/project';
import type { AIProvider, ProviderConnectionStatus } from '../types';

function cleanTopic(topic: string): string {
  return topic.trim() || 'Social Media Content Strategy';
}

function isIndonesian(input?: string, lang?: 'id' | 'en'): boolean {
  if (lang === 'en') return false;
  if (lang === 'id') return true;
  return /\b(yang|untuk|dan|cara|bukan|kesalahan|strategi|konten|bisnis|anda|tidak)\b/i.test(input || '');
}

export function inferVisualDirection(headline: string, body: string, slideType: string): VisualDirectionPlan {
  const text = `${headline} ${body}`.toLowerCase();
  let recommendedLayout: LayoutId = 'editorial-content';

  if (slideType === 'cover') {
    recommendedLayout = headline.length < 36 ? 'big-typography' : 'editorial-cover';
  } else if (slideType === 'cta') {
    recommendedLayout = 'cta-closing';
  } else if (slideType === 'quote' || headline.startsWith('"') || headline.startsWith('“')) {
    recommendedLayout = 'quote';
  } else if (/\bvs\b|banding|perbandingan|before|after|sebelum|sesudah/.test(text)) {
    recommendedLayout = 'comparison';
  } else if (/\d+%|\d+x|\d+\s*(juta|ribu|kali|persen)/.test(text) || slideType === 'stats') {
    recommendedLayout = 'statistics';
  } else if (/^\s*\d+[.)]/m.test(body) || /\b\d+\s+(cara|langkah|kesalahan|tips|hal|pilar)\b/.test(text) || slideType === 'list') {
    recommendedLayout = 'numbered-list';
  } else if (slideType === 'image-text') {
    recommendedLayout = 'image-text';
  } else if (slideType === 'full-image') {
    recommendedLayout = 'full-image';
  }

  const guidanceMap: Record<LayoutId, VisualDirectionPlan> = {
    'editorial-cover': {
      visualConcept: 'Calm magazine cover with clear eyebrow kicker, serif headline, and horizontal rule.',
      recommendedLayout: 'editorial-cover',
      typographyRecommendation: 'Playfair Display 84px bold headline + Plus Jakarta Sans 34px lead.',
      colorRecommendation: { background: '#F8F7F4', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Optional minimal editorial cutout or generous blank whitespace.',
      decorativeElements: ['Top accent pill bar', 'Horizontal divider rule'],
      compositionGuidance: 'Keep 35% open breathing room; align text left on an 8% safe margin.',
    },
    'editorial-content': {
      visualConcept: 'Structured editorial insight slide with numbered pill badge and focused body block.',
      recommendedLayout: 'editorial-content',
      typographyRecommendation: 'Playfair Display 64px title + Plus Jakarta Sans 34px body (1.5 line-height).',
      colorRecommendation: { background: '#FFFFFF', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Typographic focus — no heavy background imagery needed.',
      decorativeElements: ['Slide number pill', 'Short 180px accent divider'],
      compositionGuidance: 'Place headline in top third, divider in middle, single clear paragraph below.',
    },
    'big-typography': {
      visualConcept: 'High-impact oversized display statement to interrupt scroll.',
      recommendedLayout: 'big-typography',
      typographyRecommendation: 'League Spartan 96px uppercase/tight leading + compact footer takeaway.',
      colorRecommendation: { background: '#FFFFFF', accent: '#2F5D50', text: '#111827' },
      imageDirection: 'Pure typography composition.',
      decorativeElements: ['Uppercase category kicker'],
      compositionGuidance: 'Center visual weight in upper 60% with clean bottom margin.',
    },
    'numbered-list': {
      visualConcept: 'Scannable numbered card rows with circular accent index badges.',
      recommendedLayout: 'numbered-list',
      typographyRecommendation: 'Plus Jakarta Sans 58px title + 28px medium point cards.',
      colorRecommendation: { background: '#FFFFFF', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Card-based structured layout.',
      decorativeElements: ['Rounded surface cards', 'Circular numbered badges'],
      compositionGuidance: 'Limit to 3–4 concise lines so every row maintains uniform padding.',
    },
    quote: {
      visualConcept: 'Centered pull-quote with oversized opening quotation glyph and thin accent divider.',
      recommendedLayout: 'quote',
      typographyRecommendation: 'Playfair Display 56px italic centered + 28px attribution below.',
      colorRecommendation: { background: '#F4EFE6', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Warm paper background without distracting photos.',
      decorativeElements: ['Oversized quotation glyph', 'Centered accent rule'],
      compositionGuidance: 'Center-align vertically and horizontally with wide side margins.',
    },
    comparison: {
      visualConcept: 'Side-by-side two-column contrast cards distinguishing Before vs Strategic.',
      recommendedLayout: 'comparison',
      typographyRecommendation: 'Plus Jakarta Sans 58px title + 28px balanced column copy.',
      colorRecommendation: { background: '#FFFFFF', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Split card comparison.',
      decorativeElements: ['Neutral surface left card', 'Accent highlight right card'],
      compositionGuidance: 'Keep word count symmetrical between left and right columns.',
    },
    statistics: {
      visualConcept: 'Hero metric highlight box above concise interpretation copy.',
      recommendedLayout: 'statistics',
      typographyRecommendation: 'Space Mono / Playfair 138px figure + 54px headline + 30px context.',
      colorRecommendation: { background: '#F8F7F4', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Data-first visual card.',
      decorativeElements: ['Outlined metric stat box'],
      compositionGuidance: 'Lead visually with the number so readers grasp scale before explanation.',
    },
    'image-text': {
      visualConcept: 'Rounded upper visual frame paired with grounded editorial caption below.',
      recommendedLayout: 'image-text',
      typographyRecommendation: 'Playfair Display 54px title + 30px body.',
      colorRecommendation: { background: '#FFFFFF', accent: '#2F5D50', text: '#1F2933' },
      imageDirection: 'Upload a high-resolution photo or screenshot in the top 42% frame.',
      decorativeElements: ['24px rounded image mask'],
      compositionGuidance: 'Keep text cleanly separated beneath the image container.',
    },
    'full-image': {
      visualConcept: 'Full-bleed canvas visual anchored with a bottom contrast scrim for crisp white text.',
      recommendedLayout: 'full-image',
      typographyRecommendation: 'Playfair Display 60px white headline + 30px light slate body.',
      colorRecommendation: { background: '#0F172A', accent: '#A9C6FF', text: '#FFFFFF' },
      imageDirection: 'Full-bleed photograph or lifestyle scene.',
      decorativeElements: ['Bottom dark scrim overlay'],
      compositionGuidance: 'Keep subject focal point in upper 50% and text in lower 45%.',
    },
    'cta-closing': {
      visualConcept: 'High-contrast dark closing slide featuring a clear action pill button.',
      recommendedLayout: 'cta-closing',
      typographyRecommendation: 'Playfair Display 68px centered CTA + 28px bold pill label.',
      colorRecommendation: { background: '#1F2933', accent: '#5E887E', text: '#FFFFFF' },
      imageDirection: 'Clean dark solid backdrop for sharp contrast.',
      decorativeElements: ['Centered pill action button'],
      compositionGuidance: 'Center headline, short prompt, and single actionable CTA button.',
    },
  };

  return guidanceMap[recommendedLayout];
}

export class PromptOnlyProvider implements AIProvider {
  id = 'prompt-only' as const;
  label = 'Prompt-Based Mode (Built-in Local Intelligence)';

  async checkStatus(model: string): Promise<ProviderConnectionStatus> {
    return {
      provider: 'prompt-only',
      configured: true,
      available: true,
      model: model || 'local-structured-engine',
      message: 'Ready — works offline without external API keys.',
    };
  }

  async generateText(prompt: string): Promise<string> {
    return `Draft based on your prompt:\n\n${prompt.slice(0, 320)}\n\nTip: Copy the complete JSON instruction to Gemini, ChatGPT, or Grok, or use the structured tabs to create slides directly.`;
  }

  async generateIdeas(input: AIProjectMetaInput): Promise<AIIdeaResult[]> {
    const topic = cleanTopic(input.topic);
    const audience = input.audience || 'creators and teams';
    const idLang = isIndonesian(topic, input.language);

    if (idLang) {
      return [
        {
          title: `${topic}: 5 Kesalahan Umum yang Jarang Disadari`,
          angle: 'Problem-Solution & Audit',
          direction: `Bantu ${audience} mengenali pola kerja yang membuang waktu dan ganti dengan framework praktis.`,
          recommendedFormat: '6-Slide Educational Listicle (4:5)',
        },
        {
          title: `Mengapa Pendekatan Lama Soal ${topic} Tidak Lagi Efektif`,
          angle: 'Contrarian Perspective',
          direction: `Tantang asumsi umum di industri dengan contoh konkret dan perbandingan before vs after.`,
          recommendedFormat: '5-Slide Comparison Carousel (4:5)',
        },
        {
          title: `Playbook Praktis: Menyusun ${topic} dalam 30 Menit`,
          angle: 'Step-by-Step Tutorial',
          direction: `Panduan langkah demi langkah dari ide awal sampai eksekusi yang siap langsung dipakai.`,
          recommendedFormat: '7-Slide Practical Guide (4:5)',
        },
        {
          title: `Data & Fakta Penting di Balik ${topic}`,
          angle: 'Data-Driven Breakdown',
          direction: `Angkat satu metrik utama dan terjemahkan menjadi keputusan strategis.`,
          recommendedFormat: '5-Slide Statistics Deck (1:1)',
        },
      ];
    }

    return [
      {
        title: `5 Silent Mistakes Holding Back Your ${topic}`,
        angle: 'Problem-Solution Audit',
        direction: `Help ${audience} spot hidden friction points and replace them with repeatable workflows.`,
        recommendedFormat: '6-Slide Educational Listicle (4:5)',
      },
      {
        title: `Why Conventional ${topic} Advice Fails Modern Teams`,
        angle: 'Contrarian Perspective',
        direction: `Challenge industry defaults using sharp before-vs-after visual comparisons.`,
        recommendedFormat: '5-Slide Comparison Deck (4:5)',
      },
      {
        title: `The 30-Minute ${topic} Playbook`,
        angle: 'Practical Step-by-Step Tutorial',
        direction: `Walk through a sequential system from raw concept to final execution.`,
        recommendedFormat: '7-Slide Tutorial Carousel (4:5)',
      },
      {
        title: `What the Numbers Really Say About ${topic}`,
        angle: 'Data-Driven Insights',
        direction: `Lead with a concrete benchmark metric and unpack the strategic action behind it.`,
        recommendedFormat: '5-Slide Data Breakdown (1:1)',
      },
    ];
  }

  async generateAngles(input: AIProjectMetaInput): Promise<AIAngleResult[]> {
    const topic = cleanTopic(input.topic);
    const idLang = isIndonesian(topic, input.language);

    if (idLang) {
      return [
        {
          angleType: 'Educational',
          title: `Kerangka Lengkap Memahami ${topic}`,
          thesis: `Pecah ${topic} menjadi 3 pilar fundamental yang mudah dipahami pemula maupun tim berpengalaman.`,
          hookExample: `${topic} sering terasa rumit—padahal intinya cuma 3 komponen ini.`,
        },
        {
          angleType: 'Contrarian',
          title: `Berhenti Melakukan Kebiasaan Umum dalam ${topic}`,
          thesis: `Apa yang dianggap "standar" justru sering menurunkan kejelasan dan dampak konten.`,
          hookExample: `Semua orang mengejar kuantitas dalam ${topic}. Padahal itu penyebab utamanya gagal.`,
        },
        {
          angleType: 'Problem-Solution',
          title: `Kenapa ${topic} Terasa Berat — dan Cara Memperbaikinya`,
          thesis: `Identifikasi akar masalah lalu tawarkan checklist perbaikan cepat.`,
          hookExample: `Sudah rutin mengerjakan ${topic} tapi hasilnya stagnan? Cek 3 titik ini dulu.`,
        },
        {
          angleType: 'Storytelling',
          title: `Pelajaran Nyata Setelah Merombak Sistem ${topic} Kami`,
          thesis: `Bagikan perjalanan dari proses berantakan ke sistem yang tenang dan konsisten.`,
          hookExample: `Dulu butuh 4 jam untuk satu ${topic}. Ini perubahan kecil yang memangkasnya jadi 45 menit.`,
        },
        {
          angleType: 'Data-Driven',
          title: `Angka Kunci yang Mengubah Cara Melihat ${topic}`,
          thesis: `Gunakan metrik performa untuk menjelaskan perbedaan hasil antar strategi.`,
          hookExample: `72% waktu tim habis di tahap revisi ${topic}. Ini cara memangkasnya.`,
        },
        {
          angleType: 'Practical Tutorial',
          title: `Tutorial Langkah Demi Langkah ${topic}`,
          thesis: `Format panduan siap praktik agar audiens langsung menyimpan postingan.`,
          hookExample: `Simpan panduan ini: 4 langkah menyusun ${topic} dari nol sampai siap publish.`,
        },
      ];
    }

    return [
      {
        angleType: 'Educational',
        title: `The Core Framework Behind Effective ${topic}`,
        thesis: `Break ${topic} down into three memorable pillars any team can adopt.`,
        hookExample: `${topic} feels overwhelming until you organize it into these 3 layers.`,
      },
      {
        angleType: 'Contrarian',
        title: `Why Popular ${topic} Habits Backfire`,
        thesis: `Challenge surface best practices and show what drives real retention instead.`,
        hookExample: `More output isn't fixing your ${topic}. Better structure is.`,
      },
      {
        angleType: 'Problem-Solution',
        title: `Why ${topic} Stalls — And How to Fix It Fast`,
        thesis: `Diagnose the exact bottleneck and present an immediate operational fix.`,
        hookExample: `If your ${topic} takes hours and gets skipped, start with this audit.`,
      },
      {
        angleType: 'Storytelling',
        title: `What Changed When We Rebuilt Our ${topic} Workflow`,
        thesis: `Share a concrete before-and-after narrative grounded in real production friction.`,
        hookExample: `We cut our ${topic} production time in half without lowering quality. Here's how.`,
      },
      {
        angleType: 'Data-Driven',
        title: `The Benchmarks That Redefine ${topic}`,
        thesis: `Lead with measurable metrics that clarify what actually moves outcomes.`,
        hookExample: `3x higher saves come from one structural shift in ${topic}.`,
      },
      {
        angleType: 'Practical Tutorial',
        title: `Step-by-Step Guide to Better ${topic}`,
        thesis: `Give readers an actionable sequence they can bookmark and execute today.`,
        hookExample: `Save this checklist: 4 steps to execute ${topic} cleanly every week.`,
      },
    ];
  }

  async generateHooks(input: AIProjectMetaInput): Promise<AIHookResult[]> {
    const topic = cleanTopic(input.topic);
    const idLang = isIndonesian(topic, input.language);

    if (idLang) {
      return [
        { hookType: 'Curiosity', text: `${topic} Bukan Sekadar Masalah Teknis — Ini Pola yang Sering Terlewat`, rationale: 'Memicu rasa ingin tahu tanpa terkesan clickbait.' },
        { hookType: 'Contrarian', text: `Berhenti Meniru Template ${topic} yang Terlalu Ramai`, rationale: 'Menantang kebiasaan mayoritas untuk menghentikan scroll.' },
        { hookType: 'Problem-Oriented', text: `Kenapa ${topic} Anda Terlihat Rapi Tapi Minim Dampak?`, rationale: 'Menyentuh masalah nyata yang langsung dirasakan audiens.' },
        { hookType: 'Statistical', text: `70% Audiens Berhenti di Slide 2 Karena Kesalahan ${topic} Ini`, rationale: 'Angka konkret langsung membangun kredibilitas.' },
        { hookType: 'Storytelling', text: `Cara Kami Mengubah ${topic} dari 4 Jam Kerja Menjadi 40 Menit`, rationale: 'Menjanjikan transformasi nyata berbasis pengalaman.' },
        { hookType: 'Direct Statement', text: `Panduan Ringkas ${topic} untuk Eksekusi Lebih Tenang & Konsisten`, rationale: 'Jelas, langsung ke manfaat utama untuk audiens sibuk.' },
      ];
    }

    return [
      { hookType: 'Curiosity', text: `The Quiet Shift That Makes ${topic} Effortless`, rationale: 'Creates an open loop with calm editorial confidence.' },
      { hookType: 'Contrarian', text: `Stop Treating ${topic} Like a Volume Game`, rationale: 'Contrasts common advice to earn immediate attention.' },
      { hookType: 'Problem-Oriented', text: `Why Your ${topic} Gets Ignored After Slide 1`, rationale: 'Addresses a specific pain point directly.' },
      { hookType: 'Statistical', text: `68% of Readers Drop Off Before Slide 3 — Here Is Why`, rationale: 'Anchors attention with a concrete figure.' },
      { hookType: 'Storytelling', text: `How We Simplified ${topic} Into a 30-Minute Weekly Ritual`, rationale: 'Promises a tangible transformation story.' },
      { hookType: 'Direct Statement', text: `A Practical Playbook for High-Clarity ${topic}`, rationale: 'States value clearly for bookmark-driven readers.' },
    ];
  }

  async generateStoryline(input: AIProjectMetaInput): Promise<AIStorylineStep[]> {
    const topic = cleanTopic(input.topic);
    const count = Math.max(3, Math.min(12, input.slideCount || 6));
    const idLang = isIndonesian(topic, input.language);

    const middleBlueprints: Array<{ role: SlideType; purpose: string; msgId: string; msgEn: string; layout: LayoutId }> = [
      { role: 'content', purpose: 'Problem Introduction', msgId: `Akar masalah dalam ${topic}`, msgEn: `Core friction in ${topic}`, layout: 'editorial-content' },
      { role: 'stats', purpose: 'Context & Evidence', msgId: `Data kunci yang perlu diperhatikan`, msgEn: `Key benchmark that frames the gap`, layout: 'statistics' },
      { role: 'list', purpose: 'Main Explanation', msgId: `3 pilar utama eksekusi ${topic}`, msgEn: `3 practical pillars for ${topic}`, layout: 'numbered-list' },
      { role: 'comparison', purpose: 'Supporting Contrast', msgId: `Pendekatan lama vs pendekatan strategis`, msgEn: `Outdated habit vs strategic approach`, layout: 'comparison' },
      { role: 'quote', purpose: 'Key Takeaway', msgId: `Prinsip inti agar ${topic} tetap konsisten`, msgEn: `Core editorial principle to remember`, layout: 'quote' },
      { role: 'image-text', purpose: 'Visual Example', msgId: `Contoh penerapan nyata di lapangan`, msgEn: `Real-world visual example`, layout: 'image-text' },
      { role: 'content', purpose: 'Action Checklist', msgId: `Langkah cepat minggu ini`, msgEn: `Immediate next checklist`, layout: 'editorial-content' },
    ];

    const steps: AIStorylineStep[] = [
      {
        slideNumber: 1,
        role: 'cover',
        purpose: 'Cover / Hook',
        keyMessage: idLang ? `Hook utama tentang ${topic}` : `Compelling cover promise on ${topic}`,
        recommendedLayout: 'editorial-cover',
      },
    ];

    for (let i = 1; i < count - 1; i++) {
      const bp = middleBlueprints[(i - 1) % middleBlueprints.length];
      steps.push({
        slideNumber: i + 1,
        role: bp.role,
        purpose: bp.purpose,
        keyMessage: idLang ? bp.msgId : bp.msgEn,
        recommendedLayout: bp.layout,
      });
    }

    steps.push({
      slideNumber: count,
      role: 'cta',
      purpose: 'CTA / Closing',
      keyMessage: input.ctaType || (idLang ? 'Simpan & bagikan ke tim Anda' : 'Save & share this playbook'),
      recommendedLayout: 'cta-closing',
    });

    return steps;
  }

  async generateScript(input: AIProjectMetaInput, storyline?: AIStorylineStep[]): Promise<CanonicalCarouselPayload> {
    const topic = cleanTopic(input.topic);
    const steps = storyline && storyline.length > 0 ? storyline : await this.generateStoryline(input);
    const idLang = isIndonesian(topic, input.language);

    const slides: CanonicalSlideInput[] = steps.map((step, idx) => {
      const id = `slide-${String(idx + 1).padStart(3, '0')}`;
      if (step.role === 'cover') {
        return {
          id,
          type: 'cover',
          headline: idLang ? `${topic}: Panduan Praktis yang Terukur` : `${topic}: A Practical Framework`,
          body: idLang
            ? `Cara menyusun ${topic.toLowerCase()} untuk ${input.audience || 'audiens Anda'} dengan struktur yang lebih jernih.`
            : `How to execute ${topic} for ${input.audience || 'your audience'} with editorial clarity.`,
          supportingText: input.angle || 'EDITORIAL GUIDE',
          visualDirection: 'Generous whitespace cover with bold serif headline and top accent bar.',
          imagePrompt: '',
          layout: step.recommendedLayout,
          background: '#F8F7F4',
        };
      }
      if (step.role === 'cta') {
        return {
          id,
          type: 'cta',
          headline: idLang ? `Siap Menerapkan ${topic}?` : `Ready to Apply ${topic}?`,
          body: idLang
            ? `Simpan carousel ini sebagai referensi kerja minggu ini dan bagikan ke rekan tim Anda.`
            : `Bookmark this carousel for your next sprint and share it with your team.`,
          supportingText: input.ctaType || (idLang ? 'Simpan & Bagikan' : 'Save & Share'),
          visualDirection: 'High contrast closing CTA with centered pill button.',
          imagePrompt: '',
          layout: 'cta-closing',
          background: '#1F2933',
        };
      }
      if (step.role === 'list') {
        return {
          id,
          type: 'list',
          headline: idLang ? `3 Langkah Inti ${topic}` : `3 Core Pillars of ${topic}`,
          body: idLang
            ? `1. Tetapkan satu tujuan spesifik sebelum mulai\n2. Sederhanakan pesan menjadi poin yang mudah dipindai\n3. Akhiri dengan aksi lanjutan yang jelas`
            : `1. Anchor each deck around one specific goal\n2. Keep copy concise and scannable\n3. Close with one concrete next step`,
          supportingText: step.purpose,
          visualDirection: 'Three structured cards with numbered accent circles.',
          imagePrompt: '',
          layout: 'numbered-list',
          background: '#FFFFFF',
        };
      }
      if (step.role === 'comparison') {
        return {
          id,
          type: 'comparison',
          headline: idLang ? `Pendekatan Lama vs Strategis` : `Common Habit vs Strategic Approach`,
          body: idLang
            ? `Menumpuk informasi tanpa hierarki visual yang jelas.\nMenyajikan satu ide utama per slide dengan ruang napas yang cukup.`
            : `Crowding every slide with dense explanations.\nFocusing each slide on one clear idea with breathing room.`,
          supportingText: step.purpose,
          visualDirection: 'Side-by-side two-column comparison cards.',
          imagePrompt: '',
          layout: 'comparison',
          background: '#FFFFFF',
        };
      }
      if (step.role === 'stats') {
        return {
          id,
          type: 'stats',
          headline: idLang ? `72% Pembaca Memilih Struktur yang Ringkas` : `72% Higher Retention With Structured Slides`,
          body: idLang
            ? `Visual yang konsisten membuat pesan lebih cepat dipahami dalam hitungan detik.`
            : `Consistent visual pacing lets readers absorb complex concepts effortlessly.`,
          supportingText: 'INSIGHT METRIC',
          visualDirection: 'Metric highlight box above concise explanation.',
          imagePrompt: '',
          layout: 'statistics',
          background: '#F4EFE6',
        };
      }
      if (step.role === 'quote') {
        return {
          id,
          type: 'quote',
          headline: idLang
            ? `Kejelasan selalu mengalahkan kerumitan dalam menyampaikan ide.`
            : `Clarity always outperforms complexity when earning attention.`,
          body: idLang ? `Prinsip Utama — ${topic}` : `Core Principle — ${topic}`,
          supportingText: '',
          visualDirection: 'Centered editorial pull quote with thin divider.',
          imagePrompt: '',
          layout: 'quote',
          background: '#F4EFE6',
        };
      }
      return {
        id,
        type: step.role,
        headline: step.keyMessage,
        body: idLang
          ? `Fokus pada konteks ${input.objective || 'edukasi audiens'} agar setiap slide terasa relevan dan mudah diingat.`
          : `Connect each point directly to ${input.objective || 'practical outcomes'} so readers stay engaged through the deck.`,
        supportingText: step.purpose,
        visualDirection: 'Clean editorial layout with numbered pill and balanced copy.',
        imagePrompt: step.role === 'image-text' ? `Minimalist workspace photograph illustrating ${topic}` : '',
        layout: step.recommendedLayout,
        background: '#FFFFFF',
      };
    });

    return {
      project: {
        title: topic,
        platform: input.platform || 'Instagram',
        aspectRatio: '4:5',
        brandId: null,
        totalSlides: slides.length,
      },
      slides,
    };
  }

  async rewriteContent(text: string, style: RewriteStyle, tone?: string): Promise<string> {
    const clean = text.trim();
    if (!clean) return '';

    switch (style) {
      case 'shorten': {
        const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
        if (sentences.length > 1) return sentences[0];
        const words = clean.split(/\s+/);
        return words.length > 14 ? `${words.slice(0, 12).join(' ')}...` : clean;
      }
      case 'expand':
        return `${clean} Pastikan setiap detailnya terhubung langsung dengan kebutuhan praktis audiens serta memiliki langkah penerapan yang konkret.`;
      case 'simplify':
        return clean
          .replace(/\b(utilize|leverage|implementasi|optimalisasi)\b/gi, 'pakai')
          .replace(/\s+/g, ' ')
          .trim();
      case 'professional':
        return `${clean.replace(/!+/g, '.')} Pendekatan ini dirancang untuk menjaga kejelasan informasi dan konsistensi eksekusi tim.`;
      case 'conversational':
        return `Singkatnya gini: ${clean.charAt(0).toLowerCase() + clean.slice(1)}`;
      case 'persuasive':
        return `${clean} Mulai terapkan hari ini agar hasilnya langsung terasa di konten Anda berikutnya.`;
      case 'change-tone':
        return `[Tone: ${tone || 'Editorial'}] ${clean}`;
      default:
        return clean;
    }
  }

  async evaluateContent(payload: CanonicalCarouselPayload): Promise<AIEvaluationReport> {
    const slides = payload.slides;
    const cover = slides[0];
    const last = slides[slides.length - 1];
    const avgBodyWords =
      slides.reduce((acc, s) => acc + s.body.split(/\s+/).filter(Boolean).length, 0) /
      Math.max(slides.length, 1);

    const coverWords = (cover?.headline || '').split(/\s+/).filter(Boolean).length;
    const hookScore = coverWords >= 3 && coverWords <= 12 ? 88 : 64;
    const coherenceScore = slides.length >= 4 ? 86 : 72;
    const readabilityScore = avgBodyWords <= 35 ? 90 : avgBodyWords <= 55 ? 74 : 52;
    const densityScore = avgBodyWords <= 40 ? 85 : 60;
    const audienceScore = 82;
    const ctaScore = last?.type === 'cta' || /simpan|save|share|follow|komen|download/i.test(`${last?.headline} ${last?.body}`) ? 90 : 54;

    const headlineSet = new Set(slides.map((s) => s.headline.toLowerCase().trim()));
    const redundancyScore = headlineSet.size === slides.length ? 92 : 62;

    const toStatus = (score: number): AIEvaluationMetric['status'] =>
      score >= 80 ? 'Good' : score >= 65 ? 'Needs Attention' : 'Critical Issue';

    const metrics: AIEvaluationMetric[] = [
      {
        criterion: 'Hook strength',
        score: hookScore,
        status: toStatus(hookScore),
        feedback: coverWords <= 12 ? 'Cover headline length is punchy and scannable.' : 'Cover headline is slightly long for fast mobile scanning.',
        suggestion: 'Keep cover headline between 4 and 10 words with a strong tension or promise.',
      },
      {
        criterion: 'Storyline coherence',
        score: coherenceScore,
        status: toStatus(coherenceScore),
        feedback: `Carousel has ${slides.length} slides progressing from cover toward closing.`,
        suggestion: 'Ensure each middle slide advances one distinct step in the narrative.',
      },
      {
        criterion: 'Readability',
        score: readabilityScore,
        status: toStatus(readabilityScore),
        feedback: `Average body copy is ${Math.round(avgBodyWords)} words per slide.`,
        suggestion: 'Aim for 15–35 words per slide body so typography remains airy.',
      },
      {
        criterion: 'Information density',
        score: densityScore,
        status: toStatus(densityScore),
        feedback: avgBodyWords <= 40 ? 'Balanced single-idea density per slide.' : 'Some slides pack multiple heavy paragraphs.',
        suggestion: 'Split multi-concept slides into two sequential slides.',
      },
      {
        criterion: 'Audience relevance',
        score: audienceScore,
        status: toStatus(audienceScore),
        feedback: 'Messaging clearly addresses practical creator/team outcomes.',
        suggestion: 'Include one concrete example or metric tailored to your niche.',
      },
      {
        criterion: 'CTA relevance',
        score: ctaScore,
        status: toStatus(ctaScore),
        feedback: ctaScore >= 80 ? 'Closing slide provides a clear, specific call to action.' : 'Closing slide lacks an explicit next-step CTA.',
        suggestion: 'End with a direct action (Save, Share, Comment keyword, or Checklist link).',
      },
      {
        criterion: 'Content redundancy',
        score: redundancyScore,
        status: toStatus(redundancyScore),
        feedback: headlineSet.size === slides.length ? 'All slide headlines are distinct.' : 'Duplicate or near-duplicate headlines detected.',
        suggestion: 'Give every slide a unique angle and distinct headline.',
      },
    ];

    const overallScore = Math.round(metrics.reduce((sum, m) => sum + m.score, 0) / metrics.length);
    return {
      overallScore,
      summary:
        overallScore >= 82
          ? 'Strong, balanced carousel structure ready for visual refinement.'
          : 'Solid foundation — tightening slide copy length and CTA clarity will boost completion rate.',
      metrics,
      topRecommendations: metrics
        .filter((m) => m.score < 85)
        .slice(0, 3)
        .map((m) => `${m.criterion}: ${m.suggestion}`),
    };
  }

  async generateVisualDirection(headline: string, body: string, slideType: string): Promise<VisualDirectionPlan> {
    return inferVisualDirection(headline, body, slideType);
  }

  async generateCaption(payload: CanonicalCarouselPayload): Promise<{ caption: string; hashtags: string[] }> {
    const title = payload.project.title;
    const bullets = payload.slides
      .slice(1, Math.min(payload.slides.length - 1, 5))
      .map((s) => `• ${s.headline}`)
      .join('\n');

    const caption = [
      `${title} — ringkasan poin penting yang bisa langsung Anda terapkan:`,
      '',
      bullets || '• Bangun struktur yang jelas sebelum masuk ke detail visual.',
      '',
      'Slide mana yang paling relevan untuk workflow Anda saat ini? Simpan post ini agar mudah ditemukan kembali.',
    ].join('\n');

    const slugTag = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 20);

    return {
      caption,
      hashtags: [
        '#carouselstudio',
        '#contentstrategy',
        '#editorialdesign',
        slugTag ? `#${slugTag}` : '#socialmediatips',
      ],
    };
  }
}
