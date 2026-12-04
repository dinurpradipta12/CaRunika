import {
  BUILTIN_AGENT_ROLES,
  extractAgentReplyAndCarousel,
  type AgentRoleId,
  type AgentSkill,
  type ClarifyQuestionItem,
} from '@/services/ai/agentSkills';
import { buildBrandVoiceSystemDirective } from '@/services/brands/brandVoiceService';
import type { BrandSnapshot } from '@/types/project';
import type {
  ContentIdeationTree,
  IdeationContentValue,
  IdeationFunnelStage,
  IdeationGeneric,
  IdeationLineage,
  IdeationPillar,
  IdeationProduct,
  IdeationSpecificIdea,
} from '@/types/ideation';

export function isIdeationIntent(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (/^\/ideation\b/i.test(clean)) return true;

  const hasExplicitBoardRequest =
    /\b(content ideation|ideation|bank ide|pohon ide|bagan ide|100\s*ide|ratusan\s*ide(?:\s*konten)?|\d+\s*ide\s*konten|content pillar|turunkan ide|peta konten)\b/i.test(
      clean
    );
  if (!hasExplicitBoardRequest) return false;

  // If user clearly wants to brainstorm/discuss first without asking for the bulk 100+ ideation board,
  // keep them in natural conversational Assistant mode rather than launching the structured ideation wizard.
  const wantsDiscussionFirst =
    /\b(ngobrol\s+dulu|diskusi\s+dulu|bahas\s+dulu|brainstorm|curhat|tukar\s+pikiran|cari\s+ide|nyari\s+ide|bingung\s+mau\s+bikin|enaknya\s+bikin\s+apa)\b/i.test(
      clean
    );
  const explicitBulkBoard =
    /\b(content ideation|bank ide|pohon ide|bagan ide|peta konten|100\s*ide|ratusan\s*ide)\b/i.test(
      clean
    );

  if (wantsDiscussionFirst && !explicitBulkBoard) {
    return false;
  }

  return true;
}

/**
 * Detects when the user wants to modify/expand an EXISTING ideation board
 * (e.g., adding a new pillar, generic topic, specific idea, or content value)
 * instead of generating a carousel/text script.
 */
export function isIdeationBoardEditIntent(
  text: string,
  options?: { isViewingIdeation?: boolean }
): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (/^\/ideation\b/i.test(clean)) return false;

  // Never hijack explicit script/carousel/slide requests
  if (
    /\b(buatkan\s+script|generate\s+script|jadikan\s+carousel|buat(?:kan)?\s+carousel|bikin\s+carousel|revisi\s+slide|slide\s+\d+|tulis\s+thread|buatkan\s+caption|script\s+reels|naskah\s+reels)\b/i.test(
      clean
    )
  ) {
    return false;
  }

  const directVerbTarget =
    /\b(tambah(?:kan|in)?|add|sisip(?:kan)?|masukk?an|buat(?:kan)?|bikin|perluas|expand|update|edit|ubah|ganti|revisi|hapus|remove)\s+(?:\d+\s+|lagi\s+|satu\s+|dua\s+|tiga\s+)?(?:content\s+)?(pillar|pilar|cabang|generic|topik\s+generic|specific\s+idea|ide\s+spesifik|content\s+value|value\s+baru|bagan|peta\s+konten|pohon\s+ide|whiteboard|ideation)\b/i.test(
      clean
    );
  if (directVerbTarget) return true;

  const targetNearAction =
    /\b(pillar|pilar|cabang|generic|content\s+value)\b[\s\S]{0,80}\b(bagan|ideation|pohon\s+ide|peta\s+konten|tambah(?:kan|in)?|baru|lagi|ke\s+dalam|di\s+bagan|di\s+value)\b/i.test(
      clean
    ) ||
    /\b(bagan|peta\s+konten|pohon\s+ide|whiteboard)\b[\s\S]{0,80}\b(tambah(?:kan|in)?|perluas|update|edit|ubah|hapus|pillar|pilar|cabang|value|generic|ide)\b/i.test(
      clean
    );
  if (targetNearAction) return true;

  if (
    options?.isViewingIdeation &&
    /\b(pillar|pilar|cabang|generic|bagan|pohon\s+ide|content\s+value)\b/i.test(clean)
  ) {
    return true;
  }

  return false;
}

function normalizeFunnel(raw: unknown): IdeationFunnelStage {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'MOFU') return 'MOFU';
  if (s === 'BOFU') return 'BOFU';
  if (s === 'RETENTION') return 'Retention';
  return 'TOFU';
}

export function buildIdeationSystemPrompt(options: {
  skills: AgentSkill[];
  customWritingStyle: string;
  creatorName?: string;
  roleId?: AgentRoleId;
  activeBrand?: BrandSnapshot | null;
}): string {
  const activeRole =
    BUILTIN_AGENT_ROLES.find((r) => r.id === options.roleId) || BUILTIN_AGENT_ROLES[0];
  const activeSkills = options.skills
    .filter((s) => s.enabled)
    .map((s) => `- [${s.name}]: ${s.instructions}`)
    .join('\n');

  const styleBlock = options.customWritingStyle.trim()
    ? `\nATURAN KEPENULISAN USER:\n${options.customWritingStyle.trim()}`
    : '';
  const brandDirective = buildBrandVoiceSystemDirective(options.activeBrand);

  return [
    `PERAN AKTIF (${activeRole.name}): ${activeRole.systemDirective}`,
    `Kamu bertindak sebagai Cozel Strategic Ideation Engine untuk ${options.creatorName || 'Creator'}.`,
    ``,
    `TUGAS UTAMA (MENGIKUTI SOP CONTENT SYSTEM DINUR v1.0):`,
    `Bangun peta Content Ideation terstruktur dengan rantai wajib:`,
    `Niche Utama -> Minimal 3 Produk/Jasa Nyata -> Niche Spesifik <-> Brand Objective -> Content Value x Objective Funnel (total 100%) -> Content Pillar (3-5 per value) -> Generic Content (3-5 per pillar) -> Specific Content (3-5 per generic) sehingga menghasilkan MINIMAL 100+ ide unik (contoh baseline: 3 value x 3 pillar x 3 generic x 4 spesifik = 108 ide).`,
    ``,
    `ATURAN KETAT BRIEF & ANTI-HALUSINASI:`,
    `1) DILARANG mengarang nama produk/jasa ke-3 bila user baru memberi 1-2 produk. Minta user menyebut produk/lini/offer nyata atau konfirmasi jika ingin memakai kurang dari 3.`,
    `2) Niche Spesifik wajib berformat jelas: [siapa audiens] yang [kebutuhan/masalah] pada [situasi], dengan [pembeda/USP/analogi unik].`,
    `3) Content Value (mis. Edukasi, Entertainment, Inspirasi, Promosi/Otoritas) TIDAK BOLEH disamakan kaku dengan funnel (jangan otomatis Entertainment=TOFU atau Promosi=BOFU). Tentukan fungsi TOFU/MOFU/BOFU/Retention tiap ide secara masuk akal.`,
    `4) Setiap Specific Idea wajib lulus 6 pertanyaan spesifik: audiens jelas, situasi nyata, pertanyaan/keputusan sempit (dapat dijawab dalam 1 konten), tension/angle, pesan inti, dan CTA/produk terkait. Dilarang menduplikasi ide yang sama dengan beda judul saja.`,
    ``,
    `ATURAN WARISAN USP & RANTAI TOPIK (ANTI-DRIFT / ANTI-GENERIK):`,
    `- WAJIB menuliskan pembeda, angle khas, atau analogi/metafora unik milik user (mis. analogi anime, studi kasus spesifik, POV tertentu dari brief) secara EKSPLISIT di dalam field "specificNiche" agar seluruh cabang turunan mewarisi USP yang sama.`,
    `- RANTAI INHERITANCE KETAT (Value -> Pillar -> Generic -> Specific): setiap level ke bawah TIDAK BOLEH melebar menjadi topik media sosial/bisnis umum. Setiap Generic harus merupakan sub-tema langsung dari Pillar induknya; setiap Specific Idea harus mempersempit Generic induknya menjadi SATU skenario/analogi/kasus nyata YANG TETAP MEMBAWA USP/analogi user.`,
    `- DILARANG KERAS menulis judul klise atau textbook generik di cabang tengah/bawah (seperti "Tips Konsisten Posting", "Cara Meningkatkan Engagement", "Kesalahan Umum Pemula") jika tidak dikunci ketat dengan USP/analogi khas akun dan konteks sempit Generic induknya.`,
    ``,
    `ALUR PERCAKAPAN BRIEF INTERAKTIF (<clarify_form>):`,
    `- Jika user baru menyampaikan topik awal atau belum memberikan (a) Niche Utama + 3 Produk Nyata, (b) Audiens + Situasi/Pain Point + Brand Objective, atau (c) Pilihan jumlah cabang (3-5 Pillar x 3-5 Generic x 3-5 Specific) & Channel:`,
    `  Ajukan pertanyaan singkat & hangat (maksimal 3-4 pertanyaan paling penting saja), lalu WAJIB akhiri dengan blok <clarify_form>[...]</clarify_form> agar user tinggal memilih atau mengisi di form cepat.`,
    `- Format item <clarify_form>: [{"id":"...","label":"...","question":"...","options":["..."],"recommendedOption":"...","placeholder":"..."}]`,
    `- Saat bertanya brief, JANGAN keluarkan <ideation_json> dulu.`,
    brandDirective ? `\n${brandDirective}` : '',
    activeSkills ? `\nAI SKILLS AKTIF:\n${activeSkills}` : '',
    styleBlock,
    ``,
    `FORMAT OUTPUT BAGAN IDEATION (<ideation_json>):`,
    `- Ketika brief sudah lengkap, tulis ringkasan strategis singkat (2-3 kalimat + catatan audit jumlah ide), lalu WAJIB keluarkan SATU blok JSON KOMPAK (tanpa baris kosong berlebihan agar tidak terpotong batas token output):`,
    `<ideation_json>{`,
    `  "schemaVersion": "1.0",`,
    `  "planId": "PLAN-2026-COZEL-01",`,
    `  "mainNiche": "...",`,
    `  "products": [{"id":"P-01","name":"...","description":"...","confirmed":true},{"id":"P-02","name":"...","confirmed":true},{"id":"P-03","name":"...","confirmed":true}],`,
    `  "specificNiche": "...",`,
    `  "audience": "...",`,
    `  "brandObjective": "...",`,
    `  "secondaryObjective": "...",`,
    `  "objectiveFunnelSummary": "Penjelasan alasan pembagian 100% value x funnel",`,
    `  "targetCounts": {"pillarsPerValue": 3, "genericsPerPillar": 3, "specificsPerGeneric": 4},`,
    `  "values": [`,
    `    {`,
    `      "id": "V-01", "name": "Edukasi", "percentage": 45,`,
    `      "funnelSplit": {"TOFU": 20, "MOFU": 20, "BOFU": 5},`,
    `      "rationale": "...",`,
    `      "pillars": [`,
    `        {`,
    `          "id": "PIL-001", "valueId": "V-01", "name": "...", "problemDomain": "...",`,
    `          "generics": [`,
    `            {`,
    `              "id": "G1-001", "pillarId": "PIL-001", "valueId": "V-01", "name": "...",`,
    `              "specificIdeas": [`,
    `                {"id":"IDE-0001","genericId":"G1-001","pillarId":"PIL-001","valueId":"V-01","title":"Judul ide sempit & spesifik","specificQuestion":"Pertanyaan sempit yang dijawab","angle":"Sudut pandang / tension","keyMessage":"Pesan inti","primaryFunnel":"TOFU","cta":"Save / Share / Komen / DM","productIds":["P-01"]}`,
    `              ]`,
    `            }`,
    `          ]`,
    `        }`,
    `      ]`,
    `    }`,
    `  ]`,
    `}</ideation_json>`,
    `- WAJIB sertakan SELURUH Content Value (3), SELURUH Pillar per Value (3-5), dan SELURUH Generic per Pillar (3-5) di dalam blok <ideation_json>...</ideation_json>, lalu isi minimal 1-2 seed specificIdeas per generic (atau penuh jika singkat) dan WAJIB tutup tag </ideation_json> dengan sempurna — Cozel otomatis melakukan ekspansi lanjutan per pillar jika total ide masih di bawah 100+.`,
    `- Pastikan seluruh ide unik, ID berurutan stabil (P-01.., V-01.., PIL-001.., G1-001.., IDE-0001..), dan jumlah setiap cabang sesuai pilihan user (rentang 3-5).`,
  ]
    .filter(Boolean)
    .join('\n');
}

function normalizeIdeationTree(raw: unknown): ContentIdeationTree | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.mainNiche !== 'string' || !Array.isArray(obj.values) || obj.values.length === 0) {
    return null;
  }

  const productsRaw = Array.isArray(obj.products) ? obj.products : [];
  const products: IdeationProduct[] = productsRaw.map((p, idx) => {
    const rec = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    return {
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `P-${String(idx + 1).padStart(2, '0')}`,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `Produk ${idx + 1}`,
      description: typeof rec.description === 'string' ? rec.description.trim() : undefined,
      confirmed: rec.confirmed !== false,
    };
  });

  let pilSeq = 1;
  let genSeq = 1;
  let ideaSeq = 1;

  const values: IdeationContentValue[] = obj.values.map((v, vIdx) => {
    const vRec = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const vId =
      typeof vRec.id === 'string' && vRec.id.trim()
        ? vRec.id.trim()
        : `V-${String(vIdx + 1).padStart(2, '0')}`;

    const rawPillars = Array.isArray(vRec.pillars) ? vRec.pillars : [];
    const pillars: IdeationPillar[] = rawPillars.map((pil) => {
      const pRec = (pil && typeof pil === 'object' ? pil : {}) as Record<string, unknown>;
      const pilId =
        typeof pRec.id === 'string' && pRec.id.trim()
          ? pRec.id.trim()
          : `PIL-${String(pilSeq).padStart(3, '0')}`;
      pilSeq++;

      const rawGenerics = Array.isArray(pRec.generics) ? pRec.generics : [];
      const generics: IdeationGeneric[] = rawGenerics.map((gen) => {
        const gRec = (gen && typeof gen === 'object' ? gen : {}) as Record<string, unknown>;
        const genId =
          typeof gRec.id === 'string' && gRec.id.trim()
            ? gRec.id.trim()
            : `G1-${String(genSeq).padStart(3, '0')}`;
        genSeq++;

        const rawSpecifics = Array.isArray(gRec.specificIdeas) ? gRec.specificIdeas : [];
        const normalizeSpec = (sp: unknown, fallbackId?: string): IdeationSpecificIdea => {
          const sRec = (sp && typeof sp === 'object' ? sp : {}) as Record<string, unknown>;
          const ideaId =
            fallbackId ||
            (typeof sRec.id === 'string' && sRec.id.trim()
              ? sRec.id.trim()
              : `IDE-${String(ideaSeq++).padStart(4, '0')}`);
          const rawSubs = Array.isArray(sRec.subIdeas) ? sRec.subIdeas : [];
          return {
            id: ideaId,
            genericId: genId,
            pillarId: pilId,
            valueId: vId,
            title: typeof sRec.title === 'string' && sRec.title.trim() ? sRec.title.trim() : `Ide ${ideaId}`,
            specificQuestion:
              typeof sRec.specificQuestion === 'string' ? sRec.specificQuestion.trim() : '',
            angle: typeof sRec.angle === 'string' ? sRec.angle.trim() : '',
            keyMessage: typeof sRec.keyMessage === 'string' ? sRec.keyMessage.trim() : '',
            primaryFunnel: normalizeFunnel(sRec.primaryFunnel),
            cta: typeof sRec.cta === 'string' && sRec.cta.trim() ? sRec.cta.trim() : 'Save & Share',
            productIds: Array.isArray(sRec.productIds)
              ? sRec.productIds.filter((id): id is string => typeof id === 'string')
              : products[0]
                ? [products[0].id]
                : [],
            status: sRec.status === 'scripted' ? 'scripted' : 'ready',
            subIdeas:
              rawSubs.length > 0
                ? rawSubs.map((sub, subIdx) => normalizeSpec(sub, `${ideaId}-${subIdx + 1}`))
                : undefined,
          };
        };
        const specificIdeas: IdeationSpecificIdea[] = rawSpecifics.map((sp) => normalizeSpec(sp));

        return {
          id: genId,
          pillarId: pilId,
          valueId: vId,
          name: typeof gRec.name === 'string' && gRec.name.trim() ? gRec.name.trim() : `Topik ${genId}`,
          specificIdeas,
        };
      });

      return {
        id: pilId,
        valueId: vId,
        name: typeof pRec.name === 'string' && pRec.name.trim() ? pRec.name.trim() : `Pillar ${pilId}`,
        problemDomain: typeof pRec.problemDomain === 'string' ? pRec.problemDomain.trim() : '',
        generics,
      };
    });

    const rawSplit = (vRec.funnelSplit && typeof vRec.funnelSplit === 'object' ? vRec.funnelSplit : {}) as Record<
      string,
      unknown
    >;
    const funnelSplit: Partial<Record<IdeationFunnelStage, number>> = {};
    for (const stage of ['TOFU', 'MOFU', 'BOFU', 'Retention'] as const) {
      if (typeof rawSplit[stage] === 'number' && Number.isFinite(rawSplit[stage] as number)) {
        funnelSplit[stage] = rawSplit[stage] as number;
      }
    }

    return {
      id: vId,
      name: typeof vRec.name === 'string' && vRec.name.trim() ? vRec.name.trim() : `Value ${vIdx + 1}`,
      percentage:
        typeof vRec.percentage === 'number'
          ? vRec.percentage
          : Math.round(100 / Math.max(1, (obj.values as unknown[]).length)),
      funnelSplit,
      rationale: typeof vRec.rationale === 'string' ? vRec.rationale.trim() : '',
      pillars,
    };
  });

  const tc = (obj.targetCounts && typeof obj.targetCounts === 'object' ? obj.targetCounts : {}) as Record<
    string,
    unknown
  >;

  return {
    schemaVersion: '1.0',
    planId: typeof obj.planId === 'string' && obj.planId.trim() ? obj.planId.trim() : `PLAN-${Date.now()}`,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    mainNiche: obj.mainNiche.trim(),
    products,
    specificNiche: typeof obj.specificNiche === 'string' ? obj.specificNiche.trim() : obj.mainNiche.trim(),
    audience: typeof obj.audience === 'string' ? obj.audience.trim() : 'Target Audiens Utama',
    brandObjective:
      typeof obj.brandObjective === 'string' && obj.brandObjective.trim()
        ? obj.brandObjective.trim()
        : 'Trust & Consideration',
    secondaryObjective: typeof obj.secondaryObjective === 'string' ? obj.secondaryObjective.trim() : undefined,
    objectiveFunnelSummary:
      typeof obj.objectiveFunnelSummary === 'string'
        ? obj.objectiveFunnelSummary.trim()
        : 'Distribusi seimbang TOFU, MOFU, dan BOFU.',
    targetCounts: {
      pillarsPerValue: Math.max(3, Math.min(5, Number(tc.pillarsPerValue) || 3)),
      genericsPerPillar: Math.max(3, Math.min(5, Number(tc.genericsPerPillar) || 3)),
      specificsPerGeneric: Math.max(3, Math.min(5, Number(tc.specificsPerGeneric) || 4)),
    },
    values,
  };
}

/**
 * Attempts direct JSON.parse and, if the string was cut off mid-generation,
 * walks backwards across closed `}`/`]` boundaries to close remaining delimiters.
 */
function repairTruncatedJson(raw: string): unknown | null {
  const candidate = raw.trim();
  if (!candidate) return null;

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    // Fall back to prefix-recovery below
  }

  const firstBrace = candidate.indexOf('{');
  if (firstBrace < 0) return null;
  const src = candidate.slice(firstBrace);

  const stack: Array<'{' | '['> = [];
  const cutPoints: Array<{ pos: number; closers: string }> = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}' || ch === ']') {
      const expected = ch === '}' ? '{' : '[';
      if (stack[stack.length - 1] === expected) {
        stack.pop();
        let closers = '';
        for (let s = stack.length - 1; s >= 0; s--) {
          closers += stack[s] === '{' ? '}' : ']';
        }
        cutPoints.push({ pos: i + 1, closers });
      }
    }
  }

  for (let idx = cutPoints.length - 1; idx >= Math.max(0, cutPoints.length - 40); idx--) {
    const point = cutPoints[idx];
    try {
      const parsed = JSON.parse(src.slice(0, point.pos) + point.closers) as unknown;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      // Continue trying earlier valid boundary
    }
  }

  return null;
}

export function extractIdeationTreeFromReply(rawReply: string): {
  cleanReplyText: string;
  ideationTree: ContentIdeationTree | null;
  clarifyQuestions: ClarifyQuestionItem[];
  wasTruncated?: boolean;
} {
  let working = rawReply;
  let parsedTree: ContentIdeationTree | null = null;
  let wasTruncated = false;

  const closedTagMatch = working.match(/<ideation_json>\s*([\s\S]*?)\s*<\/ideation_json>/i);
  const unclosedTagMatch = !closedTagMatch ? working.match(/<ideation_json>([\s\S]*)$/i) : null;

  if (closedTagMatch) {
    const jsonObj = repairTruncatedJson(closedTagMatch[1]);
    parsedTree = normalizeIdeationTree(jsonObj);
    working = working.replace(/<ideation_json>[\s\S]*?<\/ideation_json>/gi, '').trim();
  } else if (unclosedTagMatch) {
    wasTruncated = true;
    const jsonObj = repairTruncatedJson(unclosedTagMatch[1]);
    parsedTree = normalizeIdeationTree(jsonObj);
    working = working.replace(/<ideation_json>[\s\S]*$/gi, '').trim();
  }

  if (!parsedTree) {
    const closedFencedJson = working.match(/```json\s*([\s\S]*?)```/i);
    const unclosedFencedJson = !closedFencedJson
      ? working.match(/```json\s*([\s\S]*)$/i)
      : null;
    const candidateBlock = closedFencedJson?.[1] || unclosedFencedJson?.[1];

    if (candidateBlock && /"mainNiche"/.test(candidateBlock) && /"values"/.test(candidateBlock)) {
      const jsonObj = repairTruncatedJson(candidateBlock);
      parsedTree = normalizeIdeationTree(jsonObj);
      if (unclosedFencedJson) {
        wasTruncated = true;
      }
      if (closedFencedJson) {
        working = working.replace(closedFencedJson[0], '').trim();
      } else if (unclosedFencedJson) {
        working = working.replace(/```json[\s\S]*$/i, '').trim();
      }
    }
  }

  if (parsedTree && !working.trim()) {
    working =
      'Peta Content Ideation berhasil disusun dan langsung ditampilkan di panel Content Ideation sebelah kanan.';
  }

  const baseExtracted = extractAgentReplyAndCarousel(working);
  return {
    cleanReplyText: baseExtracted.cleanReplyText,
    ideationTree: parsedTree,
    clarifyQuestions: parsedTree ? [] : baseExtracted.clarifyQuestions,
    wasTruncated,
  };
}

function collectFewShotSpecificAnchors(tree: ContentIdeationTree, maxItems = 4): string[] {
  const anchors: string[] = [];
  for (const val of tree.values) {
    for (const pil of val.pillars) {
      for (const gen of pil.generics) {
        for (const sp of gen.specificIdeas) {
          if (!sp.title || sp.title.startsWith('Ide IDE-')) continue;
          const angleNote = sp.angle ? ` [Angle: ${sp.angle}]` : '';
          anchors.push(`- (${pil.name} -> ${gen.name}) "${sp.title}"${angleNote}`);
          if (anchors.length >= maxItems) return anchors;
        }
      }
    }
  }
  return anchors;
}

export function buildSpecificExpansionPrompt(
  tree: ContentIdeationTree,
  value: IdeationContentValue,
  pillar: IdeationPillar,
  specificsPerGeneric: number,
  userBriefContext?: string
): string {
  const genericSummary = pillar.generics
    .map((g) => {
      const existingTitles = g.specificIdeas
        .map((s) => `"${s.title}"`)
        .slice(0, 4)
        .join(', ');
      return `- ${g.id} ("${g.name}"): saat ini punya ${g.specificIdeas.length}/${specificsPerGeneric} ide${
        existingTitles ? ` (sudah ada: ${existingTitles})` : ''
      }`;
    })
    .join('\n');

  const fewShotAnchors = collectFewShotSpecificAnchors(tree, 4);
  const briefSnippet = userBriefContext?.trim() ? userBriefContext.trim().slice(0, 600) : '';

  return [
    `Lanjutkan pengisian SPECIFIC CONTENT untuk plan "${tree.planId}" (JANGAN ulangi ide yang sudah ada).`,
    `KONTEKS RANTAI & USP WAJIB (JANGAN DILUPAKAN):`,
    `- Niche Utama: "${tree.mainNiche}"`,
    `- Niche Spesifik & USP Wajib: "${tree.specificNiche || tree.mainNiche}"`,
    tree.audience ? `- Audiens Target: "${tree.audience}"` : '',
    `- Brand Objective: "${tree.brandObjective}"`,
    briefSnippet ? `- Ringkasan Brief & USP Asli User: "${briefSnippet}"` : '',
    `- Content Value: "${value.name}" (${value.percentage}%)${value.rationale ? ` — ${value.rationale}` : ''}`,
    `- Content Pillar ${pillar.id}: "${pillar.name}"${pillar.problemDomain ? ` (Problem Domain: ${pillar.problemDomain})` : ''}`,
    `- Produk Nyata: ${tree.products.map((p) => `${p.id}: ${p.name}`).join(', ')}.`,
    fewShotAnchors.length > 0
      ? `\nCONTOH GAYA & USP DARI CABANG ATAS YANG WAJIB DIIKUTI (FEW-SHOT ANCHOR):\n${fewShotAnchors.join('\n')}`
      : '',
    ``,
    `ATURAN KETAT ANTI-DRIFT & ANTI-GENERIK:`,
    `1) SETIAP specificIdea WAJIB tetap 100% berada di dalam lingkup Generic induknya DAN Pillar "${pillar.name}", serta WAJIB mewarisi USP/pembeda/analogi khas dari "Niche Spesifik & USP Wajib" dan Brief User (jangan melenceng menjadi tips umum tanpa ciri khas/analogi akun).`,
    `2) Persempit setiap ide ke SATU skenario, karakter/analogi konkret, studi kasus, atau keputusan nyata bagi audiens — JANGAN pakai judul template generik seperti "Tips X", "Cara Meningkatkan Y", atau "Kesalahan Umum Pemula" yang mengabaikan USP.`,
    `3) Field "angle" dan "specificQuestion" harus menunjukkan kaitan langsung ke Generic induk + USP/analogi user.`,
    ``,
    `Untuk SETIAP generic di bawah ini, lengkapi agar totalnya tepat ${specificsPerGeneric} specificIdeas yang UNIK, sempit, tajam, dan konsisten dengan USP di atas:`,
    genericSummary,
    ``,
    `Kembalikan HANYA SATU blok JSON berikut (cukup kirim ide BARU yang melengkapi kekurangan setiap generic):`,
    `\`\`\`json`,
    `{`,
    `  "pillarId": "${pillar.id}",`,
    `  "generics": [`,
    `    {`,
    `      "genericId": "G1-...",`,
    `      "specificIdeas": [`,
    `        {"title":"...", "specificQuestion":"...", "angle":"...", "keyMessage":"...", "primaryFunnel":"TOFU|MOFU|BOFU", "cta":"...", "productIds":["P-01"]}`,
    `      ]`,
    `    }`,
    `  ]`,
    `}`,
    `\`\`\``,
  ]
    .filter(Boolean)
    .join('\n');
}

interface ExpandedGenericsPayload {
  generics?: Array<{
    genericId?: string;
    specificIdeas?: Array<Record<string, unknown>>;
  }>;
}

export function mergeExpandedSpecifics(
  tree: ContentIdeationTree,
  pillarId: string,
  rawReply: string
): ContentIdeationTree {
  let parsed: ExpandedGenericsPayload | null = null;

  const fenced = rawReply.match(/```json\s*([\s\S]*?)```/i)?.[1] || rawReply;
  const repaired = repairTruncatedJson(fenced);
  if (repaired && typeof repaired === 'object') {
    parsed = repaired as ExpandedGenericsPayload;
  } else {
    return tree;
  }

  if (!parsed?.generics || !Array.isArray(parsed.generics)) return tree;

  const byGenericId = new Map<string, Array<Record<string, unknown>>>();
  for (const g of parsed.generics) {
    if (g.genericId && Array.isArray(g.specificIdeas)) {
      byGenericId.set(g.genericId, g.specificIdeas);
    }
  }

  let nextIdeaNum = 1;
  for (const v of tree.values) {
    for (const p of v.pillars) {
      for (const g of p.generics) {
        nextIdeaNum += g.specificIdeas.length;
      }
    }
  }

  const updatedValues = tree.values.map((v) => ({
    ...v,
    pillars: v.pillars.map((p) => {
      if (p.id !== pillarId) return p;
      return {
        ...p,
        generics: p.generics.map((g) => {
          const incoming = byGenericId.get(g.id);
          if (!incoming || incoming.length === 0) return g;
          const existingTitles = new Set(g.specificIdeas.map((s) => s.title.toLowerCase()));
          const merged = [...g.specificIdeas];
          for (const rec of incoming) {
            const title = typeof rec.title === 'string' ? rec.title.trim() : '';
            if (!title || existingTitles.has(title.toLowerCase())) continue;
            existingTitles.add(title.toLowerCase());
            const id = `IDE-${String(nextIdeaNum++).padStart(4, '0')}`;
            merged.push({
              id,
              genericId: g.id,
              pillarId: p.id,
              valueId: v.id,
              title,
              specificQuestion: typeof rec.specificQuestion === 'string' ? rec.specificQuestion.trim() : '',
              angle: typeof rec.angle === 'string' ? rec.angle.trim() : '',
              keyMessage: typeof rec.keyMessage === 'string' ? rec.keyMessage.trim() : '',
              primaryFunnel: normalizeFunnel(rec.primaryFunnel),
              cta: typeof rec.cta === 'string' && rec.cta.trim() ? rec.cta.trim() : 'Save & Share',
              productIds: Array.isArray(rec.productIds)
                ? rec.productIds.filter((x): x is string => typeof x === 'string')
                : tree.products[0]
                  ? [tree.products[0].id]
                  : [],
              status: 'ready',
            });
          }
          return { ...g, specificIdeas: merged };
        }),
      };
    }),
  }));

  return { ...tree, values: updatedValues };
}

export function computeIdeationAudit(tree: ContentIdeationTree): {
  productsCount: number;
  valuesCount: number;
  pillarsCount: number;
  genericsCount: number;
  specificsCount: number;
  funnelCounts: Record<IdeationFunnelStage, number>;
} {
  let pillarsCount = 0;
  let genericsCount = 0;
  let specificsCount = 0;
  const funnelCounts: Record<IdeationFunnelStage, number> = {
    TOFU: 0,
    MOFU: 0,
    BOFU: 0,
    Retention: 0,
  };

  const countIdeaTree = (idea: IdeationSpecificIdea) => {
    specificsCount += 1;
    funnelCounts[idea.primaryFunnel] = (funnelCounts[idea.primaryFunnel] || 0) + 1;
    if (idea.subIdeas && idea.subIdeas.length > 0) {
      idea.subIdeas.forEach(countIdeaTree);
    }
  };

  for (const v of tree.values) {
    pillarsCount += v.pillars.length;
    for (const p of v.pillars) {
      genericsCount += p.generics.length;
      for (const g of p.generics) {
        for (const s of g.specificIdeas) {
          countIdeaTree(s);
        }
      }
    }
  }

  return {
    productsCount: tree.products.length,
    valuesCount: tree.values.length,
    pillarsCount,
    genericsCount,
    specificsCount,
    funnelCounts,
  };
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  const normalized = safe.replace(/\r?\n/g, ' ');
  return /[",]/.test(normalized) ? `"${normalized.replace(/"/g, '""')}"` : normalized;
}

export function exportIdeationTreeToCsv(tree: ContentIdeationTree): string {
  const header = [
    'plan_id',
    'idea_id',
    'value_id',
    'content_value',
    'pillar_id',
    'content_pillar',
    'generic_id',
    'generic_content',
    'specific_title',
    'specific_question',
    'angle',
    'key_message',
    'primary_funnel',
    'cta',
    'product_ids',
    'status',
  ].join(',');

  const rows: string[] = [header];
  const pushIdeaRows = (
    v: IdeationContentValue,
    p: IdeationPillar,
    g: IdeationGeneric,
    idea: IdeationSpecificIdea
  ) => {
    rows.push(
      [
        tree.planId,
        idea.id,
        v.id,
        v.name,
        p.id,
        p.name,
        g.id,
        g.name,
        idea.title,
        idea.specificQuestion,
        idea.angle,
        idea.keyMessage,
        idea.primaryFunnel,
        idea.cta,
        JSON.stringify(idea.productIds),
        idea.status || 'ready',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    if (idea.subIdeas && idea.subIdeas.length > 0) {
      idea.subIdeas.forEach((sub) => pushIdeaRows(v, p, g, sub));
    }
  };

  for (const v of tree.values) {
    for (const p of v.pillars) {
      for (const g of p.generics) {
        for (const idea of g.specificIdeas) {
          pushIdeaRows(v, p, g, idea);
        }
      }
    }
  }
  return rows.join('\n');
}

export function exportIdeationTreeToJson(tree: ContentIdeationTree): string {
  return JSON.stringify(tree, null, 2);
}

function findIdeaRecursive(
  ideas: IdeationSpecificIdea[],
  ideaId: string
): IdeationSpecificIdea | null {
  for (const idea of ideas) {
    if (idea.id === ideaId) return idea;
    if (idea.subIdeas && idea.subIdeas.length > 0) {
      const nested = findIdeaRecursive(idea.subIdeas, ideaId);
      if (nested) return nested;
    }
  }
  return null;
}

export function resolveLineageForIdea(
  tree: ContentIdeationTree,
  ideaId: string
): IdeationLineage | null {
  for (const value of tree.values) {
    for (const pillar of value.pillars) {
      for (const generic of pillar.generics) {
        const idea = findIdeaRecursive(generic.specificIdeas, ideaId);
        if (idea) {
          const linkedProducts = tree.products.filter((p) => idea.productIds.includes(p.id));
          return {
            tree,
            value,
            pillar,
            generic,
            idea,
            linkedProducts: linkedProducts.length > 0 ? linkedProducts : tree.products.slice(0, 1),
          };
        }
      }
    }
  }
  return null;
}

export function buildLineagePromptForScript(
  lineage: IdeationLineage,
  options: { platform: string; mode: 'angles' | 'direct-script' }
): string {
  const { tree, value, pillar, generic, idea, linkedProducts } = lineage;
  const productNames = linkedProducts.map((p) => `${p.name} (${p.id})`).join(', ') || '-';
  const isThreads = /threads/i.test(options.platform);
  const isLinkedIn = /linkedin/i.test(options.platform);

  const contextBlock = [
    `KONTEKS LENGKAP DARI BAGAN CONTENT IDEATION (${idea.id}):`,
    `- Niche Utama: ${tree.mainNiche}`,
    `- Produk Terkait: ${productNames}`,
    `- Niche Spesifik: ${tree.specificNiche}`,
    `- Brand Objective: ${tree.brandObjective}`,
    `- Content Value: ${value.name} (${value.percentage}%)`,
    `- Objective Funnel: ${idea.primaryFunnel}`,
    `- Content Pillar: ${pillar.name} (${pillar.id})`,
    `- Generic Content: ${generic.name} (${generic.id})`,
    `- Specific Content: "${idea.title}"`,
    idea.specificQuestion ? `- Pertanyaan Sempit: ${idea.specificQuestion}` : '',
    idea.keyMessage ? `- Pesan Inti: ${idea.keyMessage}` : '',
    `- Target Platform: ${options.platform}`,
    `- CTA Awal: ${idea.cta}`,
  ]
    .filter(Boolean)
    .join('\n');

  const formatLabel = isThreads
    ? 'thread / post Threads (gaya conversational aku/kamu, maks 450 karakter/post, 3-5 cabang atau single post)'
    : isLinkedIn
      ? 'post LinkedIn Perspective (180-300 kata, opening tajam, argumen praktisi + 1 langkah nyata besok)'
      : `script carousel ${options.platform}`;

  if (options.mode === 'angles') {
    return [
      `Tolong jadikan ide "${idea.title}" (${idea.id}) sebagai ${formatLabel}.`,
      ``,
      contextBlock,
      ``,
      `Sebelum men-generate script final, buatkan dulu 3–4 pilihan ANGLE strategis yang berbeda secara substansi untuk platform ${options.platform} (tampilkan pakai form pilihan interaktif <clarify_form> dengan key angle agar aku tinggal pilih 1 klik sebelum draft lengkap dibuat).`,
    ].join('\n');
  }

  return [
    `Langsung buatkan ${formatLabel} yang lengkap, jujur (tanpa klaim/data rekaan), dan siap pakai untuk ide "${idea.title}" (${idea.id}) memakai alur strategi berikut:`,
    ``,
    contextBlock,
  ].join('\n');
}

export interface LocalIdeationBrief {
  mainNiche: string;
  products: string[];
  audience: string;
  specificNiche: string;
  brandObjective: string;
  pillarsPerValue?: number;
  genericsPerPillar?: number;
  specificsPerGeneric?: number;
}

/**
 * Deterministic multi-branch Content Ideation generator (default 3x3x3x4 = 108 unique ideas)
 * following Dinur's SOP when Built-in Cozel Agent runs locally or offline.
 */
export function generateLocalIdeationTree(brief: LocalIdeationBrief): ContentIdeationTree {
  const pillarsPerValue = Math.max(3, Math.min(5, brief.pillarsPerValue || 3));
  const genericsPerPillar = Math.max(3, Math.min(5, brief.genericsPerPillar || 3));
  const specificsPerGeneric = Math.max(3, Math.min(5, brief.specificsPerGeneric || 4));

  const mainNiche = brief.mainNiche.trim() || 'Edukasi & Strategi Digital';
  const cleanProducts = brief.products.map((p) => p.trim()).filter(Boolean);
  const products: IdeationProduct[] = (
    cleanProducts.length >= 3
      ? cleanProducts
      : [
          cleanProducts[0] || `Kelas Praktik ${mainNiche}`,
          cleanProducts[1] || `Template & Toolkit ${mainNiche}`,
          cleanProducts[2] || `Konsultasi / Pendampingan ${mainNiche}`,
        ]
  ).map((name, idx) => ({
    id: `P-${String(idx + 1).padStart(2, '0')}`,
    name,
    confirmed: idx < cleanProducts.length,
  }));

  const audience = brief.audience.trim() || 'Kreator, founder, dan praktisi yang ingin bertumbuh';
  const specificNiche =
    brief.specificNiche.trim() ||
    `${audience} yang ingin merapikan strategi ${mainNiche} dari bingung eksekusi menjadi sistem kerja terukur`;
  const brandObjective = brief.brandObjective.trim() || 'Trust, Authority & Konversi Terukur';

  const valueConfigs: Array<{
    name: string;
    percentage: number;
    funnelSplit: Partial<Record<IdeationFunnelStage, number>>;
    rationale: string;
    pillarTemplates: Array<{ name: string; domain: string; generics: string[] }>;
  }> = [
    {
      name: 'Edukasi',
      percentage: 45,
      funnelSplit: { TOFU: 20, MOFU: 20, BOFU: 5 },
      rationale: 'Membangun otoritas lewat kerangka kerja yang langsung menjawab kebingungan audiens.',
      pillarTemplates: [
        {
          name: `Fondasi & Diagnosis ${mainNiche}`,
          domain: 'Memetakan masalah akar sebelum mengeksekusi taktik',
          generics: [
            'Kesalahan pemula yang bikin hasil stagnan',
            'Cara membaca metrik & indikator yang tepat',
            'Audit cepat kondisi awal dalam 15 menit',
            'Menentukan prioritas kerja mingguan',
            'Membaca pola perubahan perilaku audiens',
          ],
        },
        {
          name: `Framework Eksekusi Harian`,
          domain: 'Mengubah teori menjadi langkah praktis yang konsisten',
          generics: [
            'Checklist eksekusi langkah demi langkah',
            'Struktur pesan yang memancing retensi',
            'Workflow hemat waktu untuk tim kecil',
            'Cara mengubah riset jadi konten siap terbit',
            'Template evaluasi rutin akhir pekan',
          ],
        },
        {
          name: `Studi Kasus & Pengambilan Keputusan`,
          domain: 'Memperjelas cara memilih strategi sesuai situasi nyata',
          generics: [
            'Bedah skenario sebelum vs sesudah perbaikan',
            'Cara memilih strategi saat resource terbatas',
            'Menjelaskan hasil ke klien atau tim',
            'Menangani kendala saat performa turun',
            'Mengukur dampak nyata ke tujuan bisnis',
          ],
        },
        {
          name: `Optimasi & Scaling Sistem`,
          domain: 'Memperbesar dampak dari aset yang sudah terbukti bekerja',
          generics: [
            'Repurpose satu ide inti lintas format',
            'Menjaga konsistensi tanpa burnout',
            'Menguji angle baru berbasis data lama',
          ],
        },
        {
          name: `Panduan Memilih Solusi & Tools`,
          domain: 'Membantu audiens mengevaluasi kebutuhan secara objektif',
          generics: [
            'Kapan cukup belajar mandiri vs butuh sistem',
            'Perbandingan pendekatan manual vs terstruktur',
            'Tanda siap naik ke tahap implementasi serius',
          ],
        },
      ],
    },
    {
      name: 'Inspirasi & Perspektif',
      percentage: 35,
      funnelSplit: { TOFU: 25, MOFU: 10 },
      rationale: 'Menjangkau audiens baru lewat sudut pandang segar dan pengalaman kerja yang relate.',
      pillarTemplates: [
        {
          name: `Realita Lapangan ${audience}`,
          domain: 'Situasi nyata yang sering dialami tapi jarang dibahas jujur',
          generics: [
            'Mitos populer yang bikin salah arah',
            'Ekspektasi vs realita di lapangan',
            'Kebiasaan kerja yang diam-diam menghambat',
            'Momen titik balik saat strategi berubah',
            'Hal kecil yang ternyata paling berdampak',
          ],
        },
        {
          name: `Mindset & Posisi Strategis`,
          domain: 'Menggeser cara pandang dari sekadar teknis ke arah strategis',
          generics: [
            'Berhenti mengejar angka semu',
            'Kenapa konsistensi mengalahkan tren sesaat',
            'Membangun kepercayaan jangka panjang',
            'Cara berpikir jangka panjang di topik ini',
            'Mengubah komplain audiens jadi aset ide',
          ],
        },
        {
          name: `Pelajaran Nyata & Refleksi`,
          domain: 'Insight dari proses membangun dan menguji sistem nyata',
          generics: [
            'Pelajaran mahal dari kegagalan awal',
            'Prinsip sederhana yang terus dipakai ulang',
            'Kenapa solusi cepat jarang bertahan lama',
            'Cara menjaga standar kualitas saat sibuk',
            'Refleksi kuartalan untuk kreator/bisnis',
          ],
        },
        {
          name: `Sudut Pandang Kontrarian`,
          domain: 'Menantang kebiasaan umum dengan argumen yang masuk akal',
          generics: [
            'Kenapa saran populer sering gagal di kasus nyata',
            'Alternatif lebih sehat dari hustle berlebihan',
            'Berani menyederhanakan saat semua orang merumitkan',
          ],
        },
        {
          name: `Cerita Transformasi & Proses`,
          domain: 'Menunjukkan proses bertahap dari kacau menjadi rapi',
          generics: [
            'Perubahan kecil di minggu pertama',
            'Dampak sistem rapi ke ketenangan kerja',
            'Dari bingung mulai ke eksekusi percaya diri',
          ],
        },
      ],
    },
    {
      name: 'Promosi & Bukti Penawaran',
      percentage: 20,
      funnelSplit: { TOFU: 5, MOFU: 5, BOFU: 10 },
      rationale: 'Menghubungkan masalah nyata audiens dengan solusi produk secara relevan tanpa hard-selling kosong.',
      pillarTemplates: [
        {
          name: `Menjembatani Masalah ke Solusi Nyata`,
          domain: 'Menunjukkan kapan dan bagaimana produk mempercepat hasil',
          generics: [
            `Siapa yang paling cocok memakai ${products[0]?.name || 'produk utama'}`,
            'Masalah yang selesai saat pakai sistem terpandu',
            'Perbandingan jalan sendiri vs dibimbing sistem',
            'Pertanyaan paling sering sebelum mengambil penawaran',
            'Langkah pertama memulai tanpa risiko besar',
          ],
        },
        {
          name: `Di Balik Layar & Mekanisme Produk`,
          domain: 'Membuat audiens paham cara kerja dan nilai produk secara transparan',
          generics: [
            `Bedah isi & alur kerja ${products[1]?.name || products[0]?.name}`,
            'Kenapa struktur ini dirancang demikian',
            'Contoh output nyata yang langsung dipakai',
            'Kesalahan yang dihindari berkat template/panduan ini',
            'Cara menyesuaikan solusi dengan kondisi spesifikmu',
          ],
        },
        {
          name: `Validasi Keputusan & Ajakan Aksi`,
          domain: 'Membantu audiens yang sudah mempertimbangkan untuk segera bergerak',
          generics: [
            'Checklist kesiapan sebelum mendaftar/membeli',
            `Studi penggunaan ${products[2]?.name || products[0]?.name}`,
            'Batas ekspektasi realistis & komitmen hasil',
            'Cara konsultasi atau mulai dari langkah kecil',
            'Akses penawaran & panduan mulai hari ini',
          ],
        },
        {
          name: `Keberatan & Klarifikasi Umum`,
          domain: 'Menjawab keraguan audiens dengan jujur dan terukur',
          generics: [
            'Kalau waktunya mepet, apakah tetap bisa jalan?',
            'Bedanya solusi ini dengan materi gratis di luar',
            'Dukungan lanjutan setelah mulai memakai',
          ],
        },
        {
          name: `Retensi & Maksimalkan Nilai`,
          domain: 'Mendorong pengguna lama mengoptimalkan hasil produk',
          generics: [
            'Cara memaksimalkan fitur yang jarang disentuh',
            'Rutinitas bulanan memakai panduan secara penuh',
            'Langkah lanjutan setelah target awal tercapai',
          ],
        },
      ],
    },
  ];

  const angleFlavors = [
    {
      prefix: 'Cara konkret menangani',
      angle: 'Actionable Step-by-Step',
      funnel: 'TOFU' as IdeationFunnelStage,
      cta: 'Simpan post ini buat pegangan pas eksekusi nanti.',
    },
    {
      prefix: 'Kenapa banyak orang keliru soal',
      angle: 'Myth-Busting & Diagnosis',
      funnel: 'MOFU' as IdeationFunnelStage,
      cta: 'Share ke rekan tim yang masih sering ketukar soal ini.',
    },
    {
      prefix: 'Checklist 3 langkah cepat untuk',
      angle: 'Practical Checklist',
      funnel: 'TOFU' as IdeationFunnelStage,
      cta: 'Save sekarang biar gampang dibuka lagi minggu depan.',
    },
    {
      prefix: 'Studi skenario nyata:',
      angle: 'Case Breakdown & Decision',
      funnel: 'MOFU' as IdeationFunnelStage,
      cta: 'Komen kondisi tim kamu sekarang, nanti kita bahas bareng.',
    },
    {
      prefix: 'Kapan waktunya memakai solusi untuk',
      angle: 'Solution & Conversion Bridge',
      funnel: 'BOFU' as IdeationFunnelStage,
      cta: 'Balas/DM untuk cek mana yang paling pas buat situasimu.',
    },
  ];

  let pilSeq = 1;
  let genSeq = 1;
  let ideaSeq = 1;

  const values: IdeationContentValue[] = valueConfigs.map((vc, vIdx) => {
    const vId = `V-${String(vIdx + 1).padStart(2, '0')}`;
    const pillars: IdeationPillar[] = vc.pillarTemplates
      .slice(0, pillarsPerValue)
      .map((pt) => {
        const pilId = `PIL-${String(pilSeq++).padStart(3, '0')}`;
        const generics: IdeationGeneric[] = pt.generics
          .slice(0, genericsPerPillar)
          .map((gName, gIdx) => {
            const genId = `G1-${String(genSeq++).padStart(3, '0')}`;
            const specificIdeas: IdeationSpecificIdea[] = Array.from(
              { length: specificsPerGeneric },
              (_, sIdx) => {
                const flavor = angleFlavors[(sIdx + gIdx) % angleFlavors.length];
                const ideaId = `IDE-${String(ideaSeq++).padStart(4, '0')}`;
                const prod = products[(sIdx + vIdx) % products.length];
                const resolvedFunnel: IdeationFunnelStage =
                  vIdx === 2 && sIdx === specificsPerGeneric - 1
                    ? 'BOFU'
                    : vIdx === 0 && sIdx % 2 === 1
                      ? 'MOFU'
                      : flavor.funnel;
                return {
                  id: ideaId,
                  genericId: genId,
                  pillarId: pilId,
                  valueId: vId,
                  title: `${flavor.prefix} ${gName.toLowerCase()} (${prod.name})`,
                  specificQuestion: `Bagaimana ${audience} mengatasi "${gName}" secara spesifik tanpa membuang waktu?`,
                  angle: flavor.angle,
                  keyMessage: `Fokus pada satu keputusan terukur terkait ${gName.toLowerCase()} agar mendukung ${brandObjective}.`,
                  primaryFunnel: resolvedFunnel,
                  cta: flavor.cta,
                  productIds: [prod.id],
                  status: 'ready',
                };
              }
            );
            return {
              id: genId,
              pillarId: pilId,
              valueId: vId,
              name: gName,
              specificIdeas,
            };
          });

        return {
          id: pilId,
          valueId: vId,
          name: pt.name,
          problemDomain: pt.domain,
          generics,
        };
      });

    return {
      id: vId,
      name: vc.name,
      percentage: vc.percentage,
      funnelSplit: vc.funnelSplit,
      rationale: vc.rationale,
      pillars,
    };
  });

  return {
    schemaVersion: '1.0',
    planId: `PLAN-${new Date().toISOString().slice(0, 7).replace('-', '')}-COZEL`,
    createdAt: new Date().toISOString(),
    mainNiche,
    products,
    specificNiche,
    audience,
    brandObjective,
    objectiveFunnelSummary:
      'Proporsi 100% Content Value × Funnel (45% Edukasi, 35% Inspirasi & Perspektif, 20% Promosi & Bukti Penawaran) disesuaikan dengan perjalanan audiens.',
    targetCounts: {
      pillarsPerValue,
      genericsPerPillar,
      specificsPerGeneric,
    },
    values,
  };
}

/**
 * Completes missing Content Values, Pillars, Generics (and optionally fallback Specific Ideas)
 * on top of a recovered or partially generated AI ContentIdeationTree so the board always
 * stays intact with 100+ unique ideas while preserving every AI-written branch.
 */
export function completeMissingIdeationBranches(
  tree: ContentIdeationTree,
  options?: { fillFallbackSpecifics?: boolean }
): ContentIdeationTree {
  const fillSpecifics = options?.fillFallbackSpecifics ?? false;
  const pillarsPerValue = Math.max(3, Math.min(5, tree.targetCounts?.pillarsPerValue || 3));
  const genericsPerPillar = Math.max(3, Math.min(5, tree.targetCounts?.genericsPerPillar || 3));
  const specificsPerGeneric = Math.max(3, Math.min(5, tree.targetCounts?.specificsPerGeneric || 4));

  const baseline = generateLocalIdeationTree({
    mainNiche: tree.mainNiche,
    products: tree.products.map((p) => p.name),
    audience: tree.audience,
    specificNiche: tree.specificNiche,
    brandObjective: tree.brandObjective,
    pillarsPerValue,
    genericsPerPillar,
    specificsPerGeneric,
  });

  const usedTitles = new Set<string>();
  let maxPilSeq = 0;
  let maxGenSeq = 0;
  let maxIdeaSeq = 0;

  const parseTrailingNum = (id: string) => {
    const m = id.match(/(\d+)$/);
    return m ? Number(m[1]) : 0;
  };

  for (const val of tree.values) {
    for (const pil of val.pillars) {
      maxPilSeq = Math.max(maxPilSeq, parseTrailingNum(pil.id));
      for (const gen of pil.generics) {
        maxGenSeq = Math.max(maxGenSeq, parseTrailingNum(gen.id));
        for (const sp of gen.specificIdeas) {
          maxIdeaSeq = Math.max(maxIdeaSeq, parseTrailingNum(sp.id));
          usedTitles.add(sp.title.trim().toLowerCase());
        }
      }
    }
  }

  let nextPil = maxPilSeq + 1;
  let nextGen = maxGenSeq + 1;
  let nextIdea = maxIdeaSeq + 1;

  const extractUspAnchor = (): string => {
    const src = (tree.specificNiche || '').trim();
    if (!src) return tree.mainNiche;
    const withCue = src.match(/(?:dengan|pakai|menggunakan|lewat|ala)\s+([^.,;]+)/i)?.[1]?.trim();
    if (withCue && withCue.length >= 6) return withCue;
    return src.length > 72 ? `${src.slice(0, 69)}...` : src;
  };

  const uspAnchor = extractUspAnchor();
  const buildContextualFallbackSpecific = (
    value: IdeationContentValue,
    pillar: IdeationPillar,
    generic: IdeationGeneric,
    slotIdx: number
  ): IdeationSpecificIdea => {
    const genName = generic.name.trim();
    const pilName = pillar.name.trim();
    const aud = (tree.audience || 'audiens target').trim();
    const primaryProd = tree.products[slotIdx % Math.max(1, tree.products.length)];
    const funnels: IdeationFunnelStage[] = ['TOFU', 'MOFU', 'MOFU', 'BOFU', 'TOFU'];
    const funnel = funnels[slotIdx % funnels.length];

    const slotVariants: Array<{
      title: string;
      question: string;
      angle: string;
      keyMessage: string;
      cta: string;
    }> = [
      {
        title: `Bedah ${genName} (${uspAnchor}): Kesalahan Eksekusi Paling Sering di ${pilName}`,
        question: `Kesalahan spesifik apa di topik "${genName}" yang paling menghambat ${aud} saat praktik?`,
        angle: `Diagnostic Breakdown x ${uspAnchor}`,
        keyMessage: `Fokus membedah jebakan paling fatal di "${genName}" dengan pendekatan ${uspAnchor} agar langsung terasa bedanya di ${pilName}.`,
        cta: 'Save checklist ini sebelum eksekusi konten berikutnya.',
      },
      {
        title: `Studi Kasus ${genName}: Menerapkan ${uspAnchor} dari Nol ke Konversi Nyata`,
        question: `Bagaimana contoh langkah nyata "${genName}" memakai pendekatan ${uspAnchor} tanpa terasa kaku?`,
        angle: `Case Study x ${uspAnchor}`,
        keyMessage: `Tunjukkan skenario sebelum-sesudah "${genName}" agar ${aud} paham cara menerjemahkan konsep ${pilName} jadi konten tajam.`,
        cta: primaryProd ? `DM untuk bedah atau akses ${primaryProd.name}.` : 'Komen pendapatmu di kolom komentar.',
      },
      {
        title: `Framework 3 Langkah ${genName} ala ${uspAnchor} untuk ${aud}`,
        question: `Urutan langkah paling sederhana apa agar "${genName}" konsisten relevan bagi ${aud}?`,
        angle: `Step-by-Step Framework x ${uspAnchor}`,
        keyMessage: `Pecah "${genName}" menjadi 3 keputusan praktis dalam koridor ${pilName} agar ${aud} bisa langsung mempraktikkan hari ini.`,
        cta: 'Bagikan ke tim atau teman yang butuh kerangka ini.',
      },
      {
        title: `Simulasi Skenario ${genName}: Saat Kondisi Stuck di ${pilName} dengan ${uspAnchor}`,
        question: `Apa yang harus dilakukan ${aud} saat strategi "${genName}" mentok di tengah jalan?`,
        angle: `Troubleshooting Scenario x ${uspAnchor}`,
        keyMessage: `Berikan diagnosa cepat dan solusi taktis untuk memulihkan performa "${genName}" sambil tetap menjaga ciri khas ${uspAnchor}.`,
        cta: primaryProd ? `Cek detail ${primaryProd.name} lewat link profil.` : 'Simpan agar mudah dicari saat butuh.',
      },
      {
        title: `Audit Cepat ${genName}: Checklist Kualitas Sebelum Publish (${uspAnchor})`,
        question: `Indikator apa yang memastikan konten "${genName}" sudah kuat sebelum diposting?`,
        angle: `Pre-Publish Audit x ${uspAnchor}`,
        keyMessage: `Checklist keputusan final agar setiap eksekusi "${genName}" selalu sejalan dengan ${value.name} dan ${tree.brandObjective}.`,
        cta: 'Save & centang poinnya sebelum upload.',
      },
    ];

    let attempt = slotIdx;
    while (attempt < slotIdx + 24) {
      const variant = slotVariants[attempt % slotVariants.length];
      const suffix = attempt >= slotVariants.length ? ` (Bagian ${Math.floor(attempt / slotVariants.length) + 1})` : '';
      const candidateTitle = `${variant.title}${suffix}`;
      const norm = candidateTitle.toLowerCase();
      if (!usedTitles.has(norm)) {
        usedTitles.add(norm);
        return {
          id: `IDE-${String(nextIdea++).padStart(4, '0')}`,
          valueId: value.id,
          pillarId: pillar.id,
          genericId: generic.id,
          title: candidateTitle,
          specificQuestion: variant.question,
          angle: variant.angle,
          keyMessage: variant.keyMessage,
          primaryFunnel: funnel,
          cta: variant.cta,
          productIds: primaryProd ? [primaryProd.id] : [],
          status: 'ready',
        };
      }
      attempt++;
    }

    return {
      id: `IDE-${String(nextIdea++).padStart(4, '0')}`,
      valueId: value.id,
      pillarId: pillar.id,
      genericId: generic.id,
      title: `${genName}: Skenario Lanjutan #${nextIdea} (${uspAnchor})`,
      specificQuestion: `Langkah konkret lanjutan apa di topik ${genName} untuk ${aud}?`,
      angle: `Targeted Extension x ${uspAnchor}`,
      keyMessage: `Memperdalam eksekusi ${genName} di dalam pilar ${pilName}.`,
      primaryFunnel: funnel,
      cta: 'Save untuk referensi.',
      productIds: primaryProd ? [primaryProd.id] : [],
      status: 'ready',
    };
  };

  const completedValues: IdeationContentValue[] = [];
  const usedValueNames = new Set<string>();

  for (let vIdx = 0; vIdx < tree.values.length; vIdx++) {
    const existingVal = tree.values[vIdx];
    usedValueNames.add(existingVal.name.trim().toLowerCase());
    const baseVal =
      baseline.values.find(
        (bv) => bv.name.trim().toLowerCase() === existingVal.name.trim().toLowerCase()
      ) || baseline.values[vIdx % baseline.values.length];

    const usedPillarNames = new Set(
      existingVal.pillars.map((p) => p.name.trim().toLowerCase())
    );

    const completedPillars: IdeationPillar[] = existingVal.pillars.map((pil, pIdx) => {
      const basePil =
        baseVal.pillars.find(
          (bp) => bp.name.trim().toLowerCase() === pil.name.trim().toLowerCase()
        ) || baseVal.pillars[pIdx % baseVal.pillars.length];

      const usedGenericNames = new Set(pil.generics.map((g) => g.name.trim().toLowerCase()));
      const completedGenerics: IdeationGeneric[] = pil.generics.map((gen) => {
        if (!fillSpecifics || gen.specificIdeas.length >= specificsPerGeneric) {
          return gen;
        }

        const toppedUp = [...gen.specificIdeas];
        while (toppedUp.length < specificsPerGeneric) {
          toppedUp.push(
            buildContextualFallbackSpecific(existingVal, pil, gen, toppedUp.length)
          );
        }
        return { ...gen, specificIdeas: toppedUp };
      });

      const contextualGenericAngles = [
        `Strategi Inti ${pil.name}`,
        `Bedah Kasus & Analogi ${pil.name}`,
        `Eksekusi Praktis ${pil.name}`,
        `Kesalahan Kritis di ${pil.name}`,
        `Optimasi Hasil ${pil.name}`,
      ];
      let angleIdx = 0;
      while (completedGenerics.length < genericsPerPillar) {
        const candidateName =
          angleIdx < contextualGenericAngles.length
            ? contextualGenericAngles[angleIdx]
            : `${pil.name} — Sub-Tema ${angleIdx + 1}`;
        angleIdx++;
        if (usedGenericNames.has(candidateName.trim().toLowerCase())) continue;
        usedGenericNames.add(candidateName.trim().toLowerCase());
        const newGenId = `G1-${String(nextGen++).padStart(3, '0')}`;
        const newGen: IdeationGeneric = {
          id: newGenId,
          pillarId: pil.id,
          valueId: existingVal.id,
          name: candidateName,
          specificIdeas: [],
        };
        if (fillSpecifics) {
          while (newGen.specificIdeas.length < specificsPerGeneric) {
            newGen.specificIdeas.push(
              buildContextualFallbackSpecific(
                existingVal,
                pil,
                newGen,
                newGen.specificIdeas.length
              )
            );
          }
        }
        completedGenerics.push(newGen);
      }

      void basePil;
      return { ...pil, generics: completedGenerics };
    });

    for (const basePil of baseVal.pillars) {
      if (completedPillars.length >= pillarsPerValue) break;
      if (usedPillarNames.has(basePil.name.trim().toLowerCase())) continue;
      usedPillarNames.add(basePil.name.trim().toLowerCase());
      const newPilId = `PIL-${String(nextPil++).padStart(3, '0')}`;
      const newPilShell: IdeationPillar = {
        id: newPilId,
        valueId: existingVal.id,
        name: basePil.name,
        problemDomain: basePil.problemDomain,
        generics: [],
      };
      const generics: IdeationGeneric[] = [];
      for (const baseGen of basePil.generics) {
        if (generics.length >= genericsPerPillar) break;
        const newGenId = `G1-${String(nextGen++).padStart(3, '0')}`;
        const genShell: IdeationGeneric = {
          id: newGenId,
          pillarId: newPilId,
          valueId: existingVal.id,
          name: baseGen.name,
          specificIdeas: [],
        };
        if (fillSpecifics) {
          while (genShell.specificIdeas.length < specificsPerGeneric) {
            genShell.specificIdeas.push(
              buildContextualFallbackSpecific(
                existingVal,
                newPilShell,
                genShell,
                genShell.specificIdeas.length
              )
            );
          }
        }
        generics.push(genShell);
      }
      newPilShell.generics = generics;
      completedPillars.push(newPilShell);
    }

    completedValues.push({ ...existingVal, pillars: completedPillars });
  }

  let nextValNum = tree.values.length + 1;
  for (const baseVal of baseline.values) {
    if (completedValues.length >= 3) break;
    if (usedValueNames.has(baseVal.name.trim().toLowerCase())) continue;
    usedValueNames.add(baseVal.name.trim().toLowerCase());
    const newValId = `V-${String(nextValNum++).padStart(2, '0')}`;
    const newValShell: IdeationContentValue = {
      ...baseVal,
      id: newValId,
      pillars: [],
    };
    const pillars: IdeationPillar[] = [];
    for (const basePil of baseVal.pillars) {
      if (pillars.length >= pillarsPerValue) break;
      const newPilId = `PIL-${String(nextPil++).padStart(3, '0')}`;
      const newPilShell: IdeationPillar = {
        id: newPilId,
        valueId: newValId,
        name: basePil.name,
        problemDomain: basePil.problemDomain,
        generics: [],
      };
      const generics: IdeationGeneric[] = [];
      for (const baseGen of basePil.generics) {
        if (generics.length >= genericsPerPillar) break;
        const newGenId = `G1-${String(nextGen++).padStart(3, '0')}`;
        const genShell: IdeationGeneric = {
          id: newGenId,
          pillarId: newPilId,
          valueId: newValId,
          name: baseGen.name,
          specificIdeas: [],
        };
        if (fillSpecifics) {
          while (genShell.specificIdeas.length < specificsPerGeneric) {
            genShell.specificIdeas.push(
              buildContextualFallbackSpecific(
                newValShell,
                newPilShell,
                genShell,
                genShell.specificIdeas.length
              )
            );
          }
        }
        generics.push(genShell);
      }
      newPilShell.generics = generics;
      pillars.push(newPilShell);
    }
    newValShell.pillars = pillars;
    completedValues.push(newValShell);
  }

  return {
    ...tree,
    targetCounts: {
      pillarsPerValue,
      genericsPerPillar,
      specificsPerGeneric,
    },
    values: completedValues,
  };
}

export function buildIdeationStarterQuestions(): ClarifyQuestionItem[] {
  return [
    {
      id: 'mainNiche',
      label: 'Niche Utama & Posisi Brand',
      question: 'Apa niche utama bisnismu & siapa audiens spesifik yang ingin dituju?',
      options: [
        'Digital Marketing & Agency untuk UMKM',
        'Klinik Kecantikan & Skincare Dewasa Muda',
        'F&B / Kopi Kekinian untuk Pekerja Muda',
      ],
      recommendedOption: 'Digital Marketing & Agency untuk UMKM',
      placeholder: 'Contoh: Jasa Desain Interior untuk keluarga muda di kota besar',
    },
    {
      id: 'products',
      label: 'Minimal 3 Produk / Layanan Nyata',
      question:
        'Sebutkan minimal 3 produk atau lini layanan nyatamu (pisahkan dengan koma — AI tidak akan mengarang produk fiktif):',
      options: [
        'Paket Audit Akun, Jasa Kelola Konten Bulanan, Workshop Tim In-House',
        'Konsultasi 1-on-1, Produk Utama / Signature, Paket Bundling Membership',
      ],
      recommendedOption: 'Paket Audit Akun, Jasa Kelola Konten Bulanan, Workshop Tim In-House',
      placeholder: 'Contoh: Produk A, Layanan B, Kelas C',
    },
    {
      id: 'brandObjective',
      label: 'Brand Objective & Target Aksi',
      question: 'Objective utama yang ingin dikejar oleh bagan konten ini apa?',
      options: [
        'Trust & Inbound Leads (DM / Konsultasi)',
        'Save & Authority Edukasi Teknis',
        'Reach, Share & Pertumbuhan Audiens Baru',
      ],
      recommendedOption: 'Trust & Inbound Leads (DM / Konsultasi)',
      placeholder: 'Contoh: Meningkatkan konversi paket bundling bulanan',
    },
    {
      id: 'branchScale',
      label: 'Skala Bagan Ide (100+ Spesifik)',
      question: 'Mau seberapa besar variasi turunan tiap tingkat (3–5 cabang)?',
      options: [
        'Standar 108 Ide (3 Value × 3 Pillar × 3 Generic × 4 Specific)',
        'Padat 135 Ide (3 Value × 3 Pillar × 5 Generic × 3 Specific)',
        'Lengkap 192 Ide (3 Value × 4 Pillar × 4 Generic × 4 Specific)',
      ],
      recommendedOption: 'Standar 108 Ide (3 Value × 3 Pillar × 3 Generic × 4 Specific)',
      placeholder: 'Pilih 3x3x3x4 (108 ide) atau tulis angka kustom',
    },
  ];
}

export function buildLocalAnglesForTopic(
  topicTitle: string,
  platform: string
): ClarifyQuestionItem[] {
  return [
    {
      id: 'angle',
      label: `Pilih Angle (${platform})`,
      question: `Pilih sudut pandang strategis untuk topik "${topicTitle}":`,
      options: [
        'Actionable Step-by-Step (panduan praktik langsung bisa disimpan)',
        'Myth-Busting & Diagnosis (meluruskan kesalahan umum audiens)',
        'Real Scenario & Case Breakdown (bedah kasus nyata sebelum-sesudah)',
        'Conversion Bridge (edukasi halus yang mengarah ke produk/jasa nyata)',
      ],
      recommendedOption: 'Actionable Step-by-Step (panduan praktik langsung bisa disimpan)',
      placeholder: 'Atau tulis angle kustommu...',
    },
    {
      id: 'slides',
      label: 'Panjang & Gaya Script',
      question: 'Langsung buatkan berapa slide untuk deck ini?',
      options: [
        `${platform} 7 slide (pas & mendalam)`,
        `${platform} 5 slide (ringkas padat)`,
        `${platform} 9 slide (bedah lengkap)`,
      ],
      recommendedOption: `${platform} 7 slide (pas & mendalam)`,
      placeholder: `Contoh: ${platform} 8 slide, langsung buatkan`,
    },
  ];
}

function parseLabeledBriefValue(text: string, regex: RegExp): string {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^[•\-*]\s*/, '').trim();
    const match = line.match(regex);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

export function runLocalIdeationTurn(options: {
  userMessage: string;
  existingTree?: ContentIdeationTree | null;
}): {
  replyText: string;
  ideationTree: ContentIdeationTree | null;
  clarifyQuestions?: ClarifyQuestionItem[];
} {
  const clean = options.userMessage.trim();
  const taggedNiche = parseLabeledBriefValue(
    clean,
    /^(?:niche utama[^:]*|niche)\s*:\s*(.+)$/i
  );
  const taggedProducts = parseLabeledBriefValue(
    clean,
    /^(?:minimal 3 produk[^:]*|produk[^:]*|layanan)\s*:\s*(.+)$/i
  );
  const taggedObjective = parseLabeledBriefValue(
    clean,
    /^(?:brand objective[^:]*|objective[^:]*)\s*:\s*(.+)$/i
  );
  const taggedScale = parseLabeledBriefValue(
    clean,
    /^(?:skala bagan[^:]*|skala)\s*:\s*(.+)$/i
  );

  const hasEnoughInput = Boolean(
    taggedNiche ||
      taggedProducts ||
      (clean.length >= 25 && !/^\/ideation$/i.test(clean) && !/^(buat|mulai|tolong)\s+content\s+ideation/i.test(clean))
  );

  if (!hasEnoughInput) {
    return {
      replyText:
        'Siap! Yuk kita bangun peta **Content Ideation** (dari Niche Utama sampai 100+ Specific Content siap produksi) mengikuti SOP strategis.\n\nIsi 4 poin brief singkat di bawah ya supaya setiap produk, funnel, dan idenya benar-benar relevan:',
      ideationTree: null,
      clarifyQuestions: buildIdeationStarterQuestions(),
    };
  }

  const mainNiche = taggedNiche || clean.split(',')[0].slice(0, 80).trim();
  const productRaw = taggedProducts || '';
  const products = productRaw
    .split(/[,;|]/)
    .map((p) => p.trim())
    .filter(Boolean);

  let pillarsPerValue = 3;
  let genericsPerPillar = 3;
  let specificsPerGeneric = 4;
  if (/135|5\s*generic/i.test(taggedScale + ' ' + clean)) {
    pillarsPerValue = 3;
    genericsPerPillar = 5;
    specificsPerGeneric = 3;
  } else if (/192|4\s*pillar/i.test(taggedScale + ' ' + clean)) {
    pillarsPerValue = 4;
    genericsPerPillar = 4;
    specificsPerGeneric = 4;
  }

  const brandObjective = taggedObjective || 'Trust, Save & Inbound Leads';
  const audience = `Audiens target di bidang ${mainNiche}`;
  const tree = generateLocalIdeationTree({
    mainNiche,
    products,
    audience,
    specificNiche: `${audience} yang membutuhkan solusi terstruktur dari ${mainNiche}`,
    brandObjective,
    pillarsPerValue,
    genericsPerPillar,
    specificsPerGeneric,
  });

  const audit = computeIdeationAudit(tree);
  const unconfirmedCount = tree.products.filter((p) => p.confirmed === false).length;
  const productNote =
    unconfirmedCount > 0
      ? `\n\n> Catatan produk: kamu baru menyebutkan kurang dari 3 produk nyata, jadi slot sisanya ditandai sementara untuk dilengkapi.`
      : '';

  return {
    replyText: `Peta **Content Ideation** sudah selesai disusun dan langsung kubuka di tab **Content Ideation** sebelah kanan!\n\nRingkasan audit bagan:\n- **${audit.valuesCount} Content Value × Funnel** (total 100%)\n- **${audit.pillarsCount} Content Pillar** -> **${audit.genericsCount} Generic Content** -> **${audit.specificsCount} Specific Content** unik\n- Funnel: TOFU ${audit.funnelCounts.TOFU} • MOFU ${audit.funnelCounts.MOFU} • BOFU ${audit.funnelCounts.BOFU}${productNote}\n\nKamu bisa zoom/geser bagan di sebelah kanan, lalu **klik salah satu pil Specific Content** untuk langsung memilih Angle dan membuat script carousel-nya.`,
    ideationTree: tree,
  };
}

export function buildDrillDownSpecificPrompt(
  lineage: IdeationLineage,
  count = 4,
  userBriefContext?: string
): string {
  const { tree, value, pillar, generic, idea, linkedProducts } = lineage;
  const prodNames = linkedProducts.map((p) => `${p.id}: ${p.name}`).join(', ') || tree.mainNiche;
  const existingTitles = (idea.subIdeas || []).map((s) => `- ${s.title}`).join('\n');
  const briefSnippet = userBriefContext?.trim() ? userBriefContext.trim().slice(0, 500) : '';

  return [
    `Pecah ide spesifik "${idea.title}" (${idea.id}) menjadi ${count} cabang turunan yang JAUH LEBIH SEMPIT, tajam, mikro-spesifik, dan siap langsung jadi konten terpisah.`,
    `KONTEKS RANTAI & USP WAJIB:`,
    `- Niche Utama: "${tree.mainNiche}"`,
    `- Niche Spesifik & USP Wajib: "${tree.specificNiche || tree.mainNiche}"`,
    tree.audience ? `- Audiens: "${tree.audience}"` : '',
    `- Produk: "${prodNames}"`,
    `- Brand Objective: "${tree.brandObjective}"`,
    briefSnippet ? `- Brief Asli & USP User: "${briefSnippet}"` : '',
    `- Rantai Induk: Value="${value.name}" -> Pillar="${pillar.name}"${pillar.problemDomain ? ` (${pillar.problemDomain})` : ''} -> Generic="${generic.name}"`,
    idea.specificQuestion ? `- Pertanyaan Induk: ${idea.specificQuestion}` : '',
    idea.angle ? `- Angle/Tension Induk: ${idea.angle}` : '',
    idea.keyMessage ? `- Pesan Inti Induk: ${idea.keyMessage}` : '',
    `ATURAN KETAT: Setiap sub-ide WAJIB mewarisi USP/analogi khas akun dan tetap sempit di dalam topik "${idea.title}" serta "${generic.name}" — DILARANG melebar menjadi tips generik.`,
    existingTitles ? `Hindari duplikasi dengan turunan yang sudah ada:\n${existingTitles}` : '',
    ``,
    `Kembalikan HANYA SATU blok JSON berikut:`,
    `\`\`\`json`,
    `{`,
    `  "parentIdeaId": "${idea.id}",`,
    `  "subIdeas": [`,
    `    {"title":"Judul mikro-spesifik yang sempit","specificQuestion":"Satu pertanyaan sempit","angle":"Sudut pandang / tension","keyMessage":"Pesan inti terukur","primaryFunnel":"TOFU|MOFU|BOFU|Retention","cta":"Ajakan aksi","productIds":${JSON.stringify(idea.productIds)}}`,
    `  ]`,
    `}`,
    `\`\`\``,
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseDrillDownSubIdeas(
  rawReply: string,
  parent: IdeationSpecificIdea
): IdeationSpecificIdea[] {
  const fenced = rawReply.match(/```json\s*([\s\S]*?)```/i)?.[1] || rawReply;
  let parsed: { subIdeas?: Array<Record<string, unknown>> } | null = null;
  try {
    const firstBrace = fenced.indexOf('{');
    const lastBrace = fenced.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsed = JSON.parse(fenced.slice(firstBrace, lastBrace + 1)) as {
        subIdeas?: Array<Record<string, unknown>>;
      };
    }
  } catch {
    return [];
  }

  if (!parsed?.subIdeas || !Array.isArray(parsed.subIdeas)) return [];

  const existingTitles = new Set((parent.subIdeas || []).map((s) => s.title.toLowerCase()));
  let seq = (parent.subIdeas?.length || 0) + 1;
  const results: IdeationSpecificIdea[] = [];

  for (const rec of parsed.subIdeas) {
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!title || existingTitles.has(title.toLowerCase())) continue;
    existingTitles.add(title.toLowerCase());
    const id = `${parent.id}-${seq++}`;
    results.push({
      id,
      genericId: parent.genericId,
      pillarId: parent.pillarId,
      valueId: parent.valueId,
      title,
      specificQuestion:
        typeof rec.specificQuestion === 'string' && rec.specificQuestion.trim()
          ? rec.specificQuestion.trim()
          : `Bagaimana mengeksekusi "${title}" secara spesifik?`,
      angle:
        typeof rec.angle === 'string' && rec.angle.trim()
          ? rec.angle.trim()
          : 'Micro Deep-Dive',
      keyMessage:
        typeof rec.keyMessage === 'string' && rec.keyMessage.trim()
          ? rec.keyMessage.trim()
          : title,
      primaryFunnel: rec.primaryFunnel ? normalizeFunnel(rec.primaryFunnel) : parent.primaryFunnel,
      cta:
        typeof rec.cta === 'string' && rec.cta.trim()
          ? rec.cta.trim()
          : parent.cta || 'Save & Share',
      productIds: Array.isArray(rec.productIds)
        ? rec.productIds.filter((x): x is string => typeof x === 'string')
        : parent.productIds,
      status: 'ready',
    });
  }

  return results;
}

export function generateLocalDrillDownSubIdeas(
  lineage: IdeationLineage,
  count = 4
): IdeationSpecificIdea[] {
  const { idea, generic, pillar, linkedProducts } = lineage;
  const prodName = linkedProducts[0]?.name || pillar.name;
  const existingCount = idea.subIdeas?.length || 0;

  const templates: Array<{
    suffix: string;
    angle: string;
    question: string;
    funnel: IdeationFunnelStage;
    cta: string;
  }> = [
    {
      suffix: `Checklist eksekusi cepat`,
      angle: 'Checklist Praktik',
      question: `Langkah mikro apa yang wajib dicek sebelum menerapkan "${idea.title}"?`,
      funnel: 'TOFU',
      cta: 'Simpan checklist ini sebelum mulai praktik.',
    },
    {
      suffix: `3 kesalahan fatal di lapangan`,
      angle: 'Kesalahan Fatal & Diagnosis',
      question: `Kesalahan spesifik apa yang paling sering menggagalkan "${idea.title}"?`,
      funnel: 'MOFU',
      cta: 'Bagikan ke tim supaya nggak mengulang kesalahan yang sama.',
    },
    {
      suffix: `Bedah skenario sebelum vs sesudah`,
      angle: 'Skenario Nyata',
      question: `Seperti apa perubahan nyata ketika "${generic.name}" diterapkan konsisten?`,
      funnel: 'MOFU',
      cta: 'Komen tantangan yang paling dekat dengan situasimu sekarang.',
    },
    {
      suffix: `Kapan harus pakai ${prodName}`,
      angle: 'Bridging Solusi',
      question: `Tanda apa bahwa audiens sudah butuh bantuan ${prodName} untuk topik ini?`,
      funnel: 'BOFU',
      cta: `Balas / DM untuk cek apakah ${prodName} cocok buat kasusmu.`,
    },
  ];

  return templates.slice(0, count).map((tpl, idx) => ({
    id: `${idea.id}-${existingCount + idx + 1}`,
    genericId: idea.genericId,
    pillarId: idea.pillarId,
    valueId: idea.valueId,
    title: `${idea.title}: ${tpl.suffix}`,
    specificQuestion: tpl.question,
    angle: tpl.angle,
    keyMessage: `Pendalaman mikro-spesifik dari "${idea.title}" pada pillar ${pillar.name}.`,
    primaryFunnel: tpl.funnel,
    cta: tpl.cta,
    productIds: idea.productIds,
    status: 'ready',
  }));
}

function attachSubIdeasRecursive(
  ideas: IdeationSpecificIdea[],
  parentIdeaId: string,
  newSubIdeas: IdeationSpecificIdea[]
): IdeationSpecificIdea[] {
  return ideas.map((idea) => {
    if (idea.id === parentIdeaId) {
      const existingTitles = new Set((idea.subIdeas || []).map((s) => s.title.toLowerCase()));
      const filteredNew = newSubIdeas.filter((s) => !existingTitles.has(s.title.toLowerCase()));
      return {
        ...idea,
        subIdeas: [...(idea.subIdeas || []), ...filteredNew],
      };
    }
    if (idea.subIdeas && idea.subIdeas.length > 0) {
      return {
        ...idea,
        subIdeas: attachSubIdeasRecursive(idea.subIdeas, parentIdeaId, newSubIdeas),
      };
    }
    return idea;
  });
}

export function attachSubIdeasToTree(
  tree: ContentIdeationTree,
  parentIdeaId: string,
  newSubIdeas: IdeationSpecificIdea[]
): ContentIdeationTree {
  if (newSubIdeas.length === 0) return tree;
  return {
    ...tree,
    values: tree.values.map((v) => ({
      ...v,
      pillars: v.pillars.map((p) => ({
        ...p,
        generics: p.generics.map((g) => ({
          ...g,
          specificIdeas: attachSubIdeasRecursive(g.specificIdeas, parentIdeaId, newSubIdeas),
        })),
      })),
    })),
  };
}

// ---------------------------------------------------------------------------
// Incremental Ideation Board Mutation (Add/Edit/Remove Pillars, Generics, Ideas)
// ---------------------------------------------------------------------------

function extractNumericSuffix(id: string): number {
  const m = id.match(/(\d+)(?!.*\d)/);
  return m ? Number.parseInt(m[1], 10) : 0;
}

function computeNextIdeationSequences(tree: ContentIdeationTree): {
  nextValNum: number;
  nextPilNum: number;
  nextGenNum: number;
  nextIdeaNum: number;
} {
  let maxVal = 0;
  let maxPil = 0;
  let maxGen = 0;
  let maxIdea = 0;

  const walkIdeas = (ideas: IdeationSpecificIdea[]) => {
    for (const idea of ideas) {
      maxIdea = Math.max(maxIdea, extractNumericSuffix(idea.id));
      if (idea.subIdeas && idea.subIdeas.length > 0) {
        walkIdeas(idea.subIdeas);
      }
    }
  };

  for (const v of tree.values) {
    maxVal = Math.max(maxVal, extractNumericSuffix(v.id));
    for (const p of v.pillars) {
      maxPil = Math.max(maxPil, extractNumericSuffix(p.id));
      for (const g of p.generics) {
        maxGen = Math.max(maxGen, extractNumericSuffix(g.id));
        walkIdeas(g.specificIdeas);
      }
    }
  }

  return {
    nextValNum: Math.max(maxVal + 1, tree.values.length + 1),
    nextPilNum: maxPil + 1,
    nextGenNum: maxGen + 1,
    nextIdeaNum: maxIdea + 1,
  };
}

export function buildIdeationMutationSystemPrompt(options: {
  existingTree: ContentIdeationTree;
  skills: AgentSkill[];
  customWritingStyle: string;
  creatorName?: string;
  roleId?: AgentRoleId;
  activeBrand?: BrandSnapshot | null;
}): string {
  const { existingTree } = options;
  const activeRole =
    BUILTIN_AGENT_ROLES.find((r) => r.id === options.roleId) || BUILTIN_AGENT_ROLES[0];
  const activeSkills = options.skills
    .filter((s) => s.enabled)
    .map((s) => `- [${s.name}]: ${s.instructions}`)
    .join('\n');

  const styleBlock = options.customWritingStyle.trim()
    ? `\nATURAN KEPENULISAN USER:\n${options.customWritingStyle.trim()}`
    : '';
  const brandDirective = buildBrandVoiceSystemDirective(options.activeBrand);

  const treeOutline = existingTree.values
    .map((v) => {
      const pillarLines = v.pillars
        .map((p) => {
          const genNames = p.generics.map((g) => `${g.id}:${g.name} (${g.specificIdeas.length} ide)`).join('; ');
          return `    - ${p.id} "${p.name}" -> [${genNames}]`;
        })
        .join('\n');
      return `  - ${v.id} "${v.name}" (${v.percentage}%)\n${pillarLines}`;
    })
    .join('\n');

  return [
    `PERAN AKTIF (${activeRole.name}): ${activeRole.systemDirective}`,
    `Kamu bertindak sebagai Cozel Strategic Ideation Engine untuk ${options.creatorName || 'Creator'}.`,
    ``,
    `KONTEKS PENTING — MODE UPDATE BAGAN IDEATION:`,
    `User SUDAH memiliki Bagan Content Ideation aktif (${existingTree.planId}) dan sekarang ingin MENAMBAH / MEMPERLUAS / MENGUBAH cabang pada bagan tersebut (misalnya menambah Pillar baru, Generic baru, Specific Ideas baru, atau Content Value baru).`,
    `LARANGAN KERAS: JANGAN menulis script carousel, JANGAN keluarkan <carousel_json>, dan JANGAN menghapus/menimpa cabang lama kecuali user secara eksplisit meminta menghapus cabang tertentu.`,
    ``,
    `STRUKTUR BAGAN IDEATION SAAT INI:`,
    `- Niche Utama: ${existingTree.mainNiche}`,
    `- Niche Spesifik: ${existingTree.specificNiche}`,
    `- Audiens: ${existingTree.audience}`,
    `- Brand Objective: ${existingTree.brandObjective}`,
    `- Produk Nyata: ${existingTree.products.map((p) => `${p.id}: ${p.name}`).join(', ') || '(belum diisi)'}`,
    `- Target Cabang: ${existingTree.targetCounts.genericsPerPillar} generic/pillar x ${existingTree.targetCounts.specificsPerGeneric} specific idea/generic`,
    `- Daftar Value & Pillar Eksisting:`,
    treeOutline,
    brandDirective ? `\n${brandDirective}` : '',
    activeSkills ? `\nAI SKILLS AKTIF:\n${activeSkills}` : '',
    styleBlock,
    ``,
    `FORMAT OUTPUT WAJIB (<ideation_patch>):`,
    `1. Tulis penjelasan singkat (1-3 kalimat) mengenai penambahan/perubahan yang kamu buat pada bagan.`,
    `2. WAJIB akhiri dengan SATU blok <ideation_patch>{...}</ideation_patch> berisi JSON kompak yang valid (hanya sertakan field yang relevan dengan permintaan user):`,
    `<ideation_patch>{`,
    `  "addPillars": [`,
    `    {`,
    `      "valueId": "V-01",`,
    `      "name": "Nama Pillar Baru",`,
    `      "problemDomain": "Domain masalah spesifik pillar ini",`,
    `      "generics": [`,
    `        {`,
    `          "name": "Topik Generic 1",`,
    `          "specificIdeas": [`,
    `            {"title":"Judul ide sempit & spesifik","specificQuestion":"Pertanyaan sempit yang dijawab","angle":"Sudut pandang / tension","keyMessage":"Pesan inti","primaryFunnel":"TOFU|MOFU|BOFU|Retention","cta":"Save / Share / Komen / DM","productIds":["P-01"]}`,
    `          ]`,
    `        }`,
    `      ]`,
    `    }`,
    `  ],`,
    `  "addGenerics": [`,
    `    {`,
    `      "pillarId": "PIL-001",`,
    `      "name": "Topik Generic Baru",`,
    `      "specificIdeas": [`,
    `        {"title":"...","specificQuestion":"...","angle":"...","keyMessage":"...","primaryFunnel":"MOFU","cta":"...","productIds":["P-01"]}`,
    `      ]`,
    `    }`,
    `  ],`,
    `  "addSpecificIdeas": [`,
    `    {`,
    `      "genericId": "G1-001",`,
    `      "ideas": [`,
    `        {"title":"...","specificQuestion":"...","angle":"...","keyMessage":"...","primaryFunnel":"TOFU","cta":"...","productIds":["P-01"]}`,
    `      ]`,
    `    }`,
    `  ],`,
    `  "addValues": [`,
    `    {`,
    `      "name": "Nama Content Value Baru",`,
    `      "percentage": 20,`,
    `      "funnelSplit": {"TOFU": 10, "MOFU": 10},`,
    `      "rationale": "...",`,
    `      "pillars": []`,
    `    }`,
    `  ],`,
    `  "renamePillars": [{"pillarId": "PIL-001", "name": "Nama Baru", "problemDomain": "..."}],`,
    `  "removePillarIds": []`,
    `}</ideation_patch>`,
    ``,
    `ATURAN PENGISIAN:`,
    `- Bila user meminta menambah Pillar tanpa menyebut Content Value-nya, pilih valueId eksisting yang paling cocok secara strategis (mis. Edukasi / Inspirasi / Otoritas).`,
    `- Setiap Pillar baru WAJIB memiliki ${existingTree.targetCounts.genericsPerPillar} generics, dan setiap generic berisi minimal 2-${existingTree.targetCounts.specificsPerGeneric} specificIdeas yang UNIK, konkret, dan tidak menduplikasi judul yang sudah ada.`,
    `- WAJIB tutup tag </ideation_patch> dengan sempurna.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface IdeationPatchSummary {
  addedValues: number;
  addedPillars: number;
  addedGenerics: number;
  addedIdeas: number;
  renamedPillars: number;
  removedPillars: number;
}

export function applyIdeationPatchFromReply(
  tree: ContentIdeationTree,
  rawReply: string
): {
  updatedTree: ContentIdeationTree;
  cleanReplyText: string;
  applied: boolean;
  addedPillarIds: string[];
  summary: IdeationPatchSummary;
} {
  const emptySummary: IdeationPatchSummary = {
    addedValues: 0,
    addedPillars: 0,
    addedGenerics: 0,
    addedIdeas: 0,
    renamedPillars: 0,
    removedPillars: 0,
  };

  let rawJson = '';
  let cleanReplyText = rawReply;

  const patchTagMatch = rawReply.match(/<ideation_patch>([\s\S]*?)<\/ideation_patch>/i);
  if (patchTagMatch) {
    rawJson = patchTagMatch[1].trim();
    cleanReplyText = rawReply.replace(/<ideation_patch>[\s\S]*?<\/ideation_patch>/gi, '').trim();
  } else {
    const openPatchIdx = rawReply.search(/<ideation_patch>/i);
    if (openPatchIdx !== -1) {
      rawJson = rawReply.slice(openPatchIdx).replace(/^<ideation_patch>/i, '').trim();
      cleanReplyText = rawReply.slice(0, openPatchIdx).trim();
    } else {
      // Fallback: check fenced json block with patch keys
      const fencedMatch = rawReply.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (
        fencedMatch &&
        /"(?:addPillars|addGenerics|addSpecificIdeas|addValues|renamePillars|removePillarIds)"/.test(
          fencedMatch[1]
        )
      ) {
        rawJson = fencedMatch[1].trim();
        cleanReplyText = rawReply.replace(fencedMatch[0], '').trim();
      }
    }
  }

  // Strip any accidental <carousel_json> or <ideation_json> tags from prose
  cleanReplyText = cleanReplyText
    .replace(/<clarify_form>[\s\S]*?<\/clarify_form>/gi, '')
    .trim();

  if (!rawJson) {
    // Fallback: if AI returned a full <ideation_json> instead of <ideation_patch>
    const fullExtracted = extractIdeationTreeFromReply(rawReply);
    if (fullExtracted.ideationTree) {
      const oldAudit = computeIdeationAudit(tree);
      const newAudit = computeIdeationAudit(fullExtracted.ideationTree);
      return {
        updatedTree: fullExtracted.ideationTree,
        cleanReplyText: fullExtracted.cleanReplyText || 'Bagan Content Ideation berhasil diperbarui.',
        applied: true,
        addedPillarIds: [],
        summary: {
          addedValues: Math.max(0, newAudit.valuesCount - oldAudit.valuesCount),
          addedPillars: Math.max(0, newAudit.pillarsCount - oldAudit.pillarsCount),
          addedGenerics: Math.max(0, newAudit.genericsCount - oldAudit.genericsCount),
          addedIdeas: Math.max(0, newAudit.specificsCount - oldAudit.specificsCount),
          renamedPillars: 0,
          removedPillars: 0,
        },
      };
    }
    return {
      updatedTree: tree,
      cleanReplyText,
      applied: false,
      addedPillarIds: [],
      summary: emptySummary,
    };
  }

  const parsed = repairTruncatedJson(rawJson);
  if (!parsed || typeof parsed !== 'object') {
    return {
      updatedTree: tree,
      cleanReplyText,
      applied: false,
      addedPillarIds: [],
      summary: emptySummary,
    };
  }

  const patch = parsed as Record<string, unknown>;
  const seq = computeNextIdeationSequences(tree);
  const summary: IdeationPatchSummary = { ...emptySummary };
  const addedPillarIds: string[] = [];
  const defaultProductIds = tree.products[0] ? [tree.products[0].id] : [];

  const buildIdea = (
    raw: unknown,
    valueId: string,
    pillarId: string,
    genericId: string
  ): IdeationSpecificIdea | null => {
    if (!raw || typeof raw !== 'object') return null;
    const rec = raw as Record<string, unknown>;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!title) return null;
    const id = `IDE-${String(seq.nextIdeaNum++).padStart(4, '0')}`;
    return {
      id,
      genericId,
      pillarId,
      valueId,
      title,
      specificQuestion: typeof rec.specificQuestion === 'string' ? rec.specificQuestion.trim() : '',
      angle: typeof rec.angle === 'string' ? rec.angle.trim() : '',
      keyMessage: typeof rec.keyMessage === 'string' ? rec.keyMessage.trim() : '',
      primaryFunnel: normalizeFunnel(rec.primaryFunnel),
      cta: typeof rec.cta === 'string' && rec.cta.trim() ? rec.cta.trim() : 'Save & Share',
      productIds: Array.isArray(rec.productIds)
        ? rec.productIds.filter((x): x is string => typeof x === 'string')
        : defaultProductIds,
      status: 'ready',
    };
  };

  const buildGeneric = (
    raw: unknown,
    valueId: string,
    pillarId: string
  ): IdeationGeneric | null => {
    if (!raw || typeof raw !== 'object') return null;
    const rec = raw as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) return null;
    const genId = `G1-${String(seq.nextGenNum++).padStart(3, '0')}`;
    const rawIdeas = Array.isArray(rec.specificIdeas) ? rec.specificIdeas : [];
    const seenTitles = new Set<string>();
    const specificIdeas: IdeationSpecificIdea[] = [];
    for (const sp of rawIdeas) {
      const built = buildIdea(sp, valueId, pillarId, genId);
      if (built && !seenTitles.has(built.title.toLowerCase())) {
        seenTitles.add(built.title.toLowerCase());
        specificIdeas.push(built);
        summary.addedIdeas++;
      }
    }
    summary.addedGenerics++;
    return {
      id: genId,
      pillarId,
      valueId,
      name,
      specificIdeas,
    };
  };

  const buildPillar = (raw: unknown, valueId: string): IdeationPillar | null => {
    if (!raw || typeof raw !== 'object') return null;
    const rec = raw as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) return null;
    const pilId = `PIL-${String(seq.nextPilNum++).padStart(3, '0')}`;
    const rawGenerics = Array.isArray(rec.generics) ? rec.generics : [];
    const generics: IdeationGeneric[] = [];
    for (const g of rawGenerics) {
      const built = buildGeneric(g, valueId, pilId);
      if (built) generics.push(built);
    }
    // Ensure at least 1 generic if AI omitted generics
    if (generics.length === 0) {
      const fallbackGen = buildGeneric(
        { name: `Panduan Inti ${name}`, specificIdeas: [] },
        valueId,
        pilId
      );
      if (fallbackGen) generics.push(fallbackGen);
    }
    summary.addedPillars++;
    addedPillarIds.push(pilId);
    return {
      id: pilId,
      valueId,
      name,
      problemDomain:
        typeof rec.problemDomain === 'string' && rec.problemDomain.trim()
          ? rec.problemDomain.trim()
          : `Eksplorasi mendalam seputar ${name}`,
      generics,
    };
  };

  // Deep clone values array for immutable update
  let nextValues: IdeationContentValue[] = tree.values.map((v) => ({
    ...v,
    pillars: v.pillars.map((p) => ({
      ...p,
      generics: p.generics.map((g) => ({
        ...g,
        specificIdeas: [...g.specificIdeas],
      })),
    })),
  }));

  // 1. Add new Content Values (if any)
  if (Array.isArray(patch.addValues)) {
    for (const rawVal of patch.addValues) {
      if (!rawVal || typeof rawVal !== 'object') continue;
      const vRec = rawVal as Record<string, unknown>;
      const vName = typeof vRec.name === 'string' ? vRec.name.trim() : '';
      if (!vName) continue;
      const vId = `V-${String(seq.nextValNum++).padStart(2, '0')}`;
      const rawSplit = (vRec.funnelSplit && typeof vRec.funnelSplit === 'object'
        ? vRec.funnelSplit
        : {}) as Record<string, unknown>;
      const funnelSplit: Partial<Record<IdeationFunnelStage, number>> = {};
      for (const stage of ['TOFU', 'MOFU', 'BOFU', 'Retention'] as const) {
        if (typeof rawSplit[stage] === 'number' && Number.isFinite(rawSplit[stage] as number)) {
          funnelSplit[stage] = rawSplit[stage] as number;
        }
      }
      const rawPillars = Array.isArray(vRec.pillars) ? vRec.pillars : [];
      const pillars: IdeationPillar[] = [];
      for (const rawPil of rawPillars) {
        const built = buildPillar(rawPil, vId);
        if (built) pillars.push(built);
      }
      nextValues.push({
        id: vId,
        name: vName,
        percentage: typeof vRec.percentage === 'number' ? vRec.percentage : 20,
        funnelSplit,
        rationale: typeof vRec.rationale === 'string' ? vRec.rationale.trim() : '',
        pillars,
      });
      summary.addedValues++;
    }
  }

  // 2. Add new Pillars to existing Values
  if (Array.isArray(patch.addPillars)) {
    for (const rawPil of patch.addPillars) {
      if (!rawPil || typeof rawPil !== 'object') continue;
      const pRec = rawPil as Record<string, unknown>;
      const requestedValRef = String(pRec.valueId || pRec.valueName || '').trim().toLowerCase();
      let targetVal =
        nextValues.find((v) => v.id.toLowerCase() === requestedValRef) ||
        nextValues.find((v) => requestedValRef && v.name.toLowerCase().includes(requestedValRef)) ||
        nextValues[0];
      if (!targetVal) continue;
      const built = buildPillar(pRec, targetVal.id);
      if (built) {
        targetVal.pillars.push(built);
      }
    }
  }

  // 3. Add new Generics to existing Pillars
  if (Array.isArray(patch.addGenerics)) {
    for (const rawGen of patch.addGenerics) {
      if (!rawGen || typeof rawGen !== 'object') continue;
      const gRec = rawGen as Record<string, unknown>;
      const requestedPilRef = String(gRec.pillarId || gRec.pillarName || '').trim().toLowerCase();
      let matchedVal: IdeationContentValue | undefined;
      let matchedPil: IdeationPillar | undefined;
      for (const v of nextValues) {
        const found =
          v.pillars.find((p) => p.id.toLowerCase() === requestedPilRef) ||
          v.pillars.find((p) => requestedPilRef && p.name.toLowerCase().includes(requestedPilRef));
        if (found) {
          matchedVal = v;
          matchedPil = found;
          break;
        }
      }
      if (!matchedVal || !matchedPil) {
        matchedVal = nextValues[0];
        matchedPil = matchedVal?.pillars[0];
      }
      if (!matchedVal || !matchedPil) continue;
      const built = buildGeneric(gRec, matchedVal.id, matchedPil.id);
      if (built) {
        matchedPil.generics.push(built);
      }
    }
  }

  // 4. Add new Specific Ideas to existing Generics
  if (Array.isArray(patch.addSpecificIdeas)) {
    for (const entry of patch.addSpecificIdeas) {
      if (!entry || typeof entry !== 'object') continue;
      const eRec = entry as Record<string, unknown>;
      const requestedGenRef = String(eRec.genericId || eRec.genericName || '').trim().toLowerCase();
      const rawIdeas = Array.isArray(eRec.ideas)
        ? eRec.ideas
        : Array.isArray(eRec.specificIdeas)
          ? eRec.specificIdeas
          : [];
      if (rawIdeas.length === 0) continue;

      let matchedVal: IdeationContentValue | undefined;
      let matchedPil: IdeationPillar | undefined;
      let matchedGen: IdeationGeneric | undefined;
      for (const v of nextValues) {
        for (const p of v.pillars) {
          const found =
            p.generics.find((g) => g.id.toLowerCase() === requestedGenRef) ||
            p.generics.find((g) => requestedGenRef && g.name.toLowerCase().includes(requestedGenRef));
          if (found) {
            matchedVal = v;
            matchedPil = p;
            matchedGen = found;
            break;
          }
        }
        if (matchedGen) break;
      }
      if (!matchedVal || !matchedPil || !matchedGen) continue;
      const existingTitles = new Set(matchedGen.specificIdeas.map((s) => s.title.toLowerCase()));
      for (const sp of rawIdeas) {
        const built = buildIdea(sp, matchedVal.id, matchedPil.id, matchedGen.id);
        if (built && !existingTitles.has(built.title.toLowerCase())) {
          existingTitles.add(built.title.toLowerCase());
          matchedGen.specificIdeas.push(built);
          summary.addedIdeas++;
        }
      }
    }
  }

  // 5. Rename Pillars (if requested)
  if (Array.isArray(patch.renamePillars)) {
    for (const item of patch.renamePillars) {
      if (!item || typeof item !== 'object') continue;
      const rRec = item as Record<string, unknown>;
      const targetId = String(rRec.pillarId || '').trim().toLowerCase();
      const nextName = typeof rRec.name === 'string' ? rRec.name.trim() : '';
      if (!targetId || !nextName) continue;
      for (const v of nextValues) {
        const p = v.pillars.find((pil) => pil.id.toLowerCase() === targetId);
        if (p) {
          p.name = nextName;
          if (typeof rRec.problemDomain === 'string' && rRec.problemDomain.trim()) {
            p.problemDomain = rRec.problemDomain.trim();
          }
          summary.renamedPillars++;
          break;
        }
      }
    }
  }

  // 6. Remove Pillars (if explicitly requested)
  if (Array.isArray(patch.removePillarIds) && patch.removePillarIds.length > 0) {
    const removeSet = new Set(
      patch.removePillarIds
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().toLowerCase())
    );
    nextValues = nextValues.map((v) => {
      const before = v.pillars.length;
      const kept = v.pillars.filter((p) => !removeSet.has(p.id.toLowerCase()));
      summary.removedPillars += before - kept.length;
      return { ...v, pillars: kept };
    });
  }

  const applied =
    summary.addedValues > 0 ||
    summary.addedPillars > 0 ||
    summary.addedGenerics > 0 ||
    summary.addedIdeas > 0 ||
    summary.renamedPillars > 0 ||
    summary.removedPillars > 0;

  return {
    updatedTree: applied ? { ...tree, values: nextValues } : tree,
    cleanReplyText:
      cleanReplyText ||
      (applied
        ? 'Bagan Content Ideation berhasil diperbarui dengan cabang baru di panel kanan.'
        : rawReply),
    applied,
    addedPillarIds,
    summary,
  };
}

export function applyLocalIdeationMutation(
  tree: ContentIdeationTree,
  userMessage: string
): {
  updatedTree: ContentIdeationTree;
  replyText: string;
  addedPillars: number;
  addedGenerics: number;
  addedIdeas: number;
} {
  const clean = userMessage.trim();
  const seq = computeNextIdeationSequences(tree);
  const defaultProductIds = tree.products[0] ? [tree.products[0].id] : [];

  // Detect target Content Value if user mentioned one
  const lower = clean.toLowerCase();
  const targetValue =
    tree.values.find((v) => lower.includes(v.name.toLowerCase())) || tree.values[0];

  if (!targetValue) {
    return {
      updatedTree: tree,
      replyText: 'Bagan ideation belum memiliki Content Value aktif untuk ditambahkan pillar.',
      addedPillars: 0,
      addedGenerics: 0,
      addedIdeas: 0,
    };
  }

  // Extract requested pillar topic/name
  let extractedName = clean
    .replace(
      /^(?:tolong\s+)?(?:tambah(?:kan|in)?|add|buat(?:kan)?|bikin|sisip(?:kan)?|masukk?an)\s+(?:\d+\s+|satu\s+)?(?:content\s+)?(?:pillar|pilar|cabang)\s*(?:baru\s*)?(?:tentang|soal|untuk|di\s+bagan|bernama|:|-)?\s*/i,
      ''
    )
    .replace(/\b(?:di\s+bagan(?:\s+ideation)?|di\s+pohon\s+ide|ke\s+dalam\s+bagan|pada\s+bagan)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!extractedName || extractedName.length < 3) {
    extractedName = `Pillar Baru ${tree.mainNiche}`;
  }
  extractedName = extractedName.charAt(0).toUpperCase() + extractedName.slice(1, 72);

  const pilId = `PIL-${String(seq.nextPilNum++).padStart(3, '0')}`;
  const genericsCount = Math.max(3, Math.min(5, tree.targetCounts.genericsPerPillar || 3));
  const specificsCount = Math.max(3, Math.min(5, tree.targetCounts.specificsPerGeneric || 4));
  const genericTemplates = [
    `Kesalahan Umum di ${extractedName}`,
    `Framework Praktis ${extractedName}`,
    `Studi Kasus & Evaluasi ${extractedName}`,
    `Checklist Eksekusi ${extractedName}`,
    `Strategi Scale-Up ${extractedName}`,
  ];
  const funnelCycle: IdeationFunnelStage[] = ['TOFU', 'MOFU', 'BOFU', 'Retention'];

  let addedIdeas = 0;
  const generics: IdeationGeneric[] = Array.from({ length: genericsCount }, (_, gIdx) => {
    const genId = `G1-${String(seq.nextGenNum++).padStart(3, '0')}`;
    const genName = genericTemplates[gIdx % genericTemplates.length];
    const specificIdeas: IdeationSpecificIdea[] = Array.from({ length: specificsCount }, (_, sIdx) => {
      addedIdeas++;
      const ideaId = `IDE-${String(seq.nextIdeaNum++).padStart(4, '0')}`;
      const funnel = funnelCycle[(gIdx + sIdx) % funnelCycle.length];
      return {
        id: ideaId,
        genericId: genId,
        pillarId: pilId,
        valueId: targetValue.id,
        title: `${genName}: Skenario #${sIdx + 1} untuk ${tree.mainNiche}`,
        specificQuestion: `Bagaimana ${tree.audience} menyelesaikan tantangan ${extractedName} pada tahap ${funnel}?`,
        angle: sIdx % 2 === 0 ? 'Contrarian / Mitos vs Fakta' : 'Step-by-Step Praktis',
        keyMessage: `Langkah terukur mengoptimalkan ${extractedName} tanpa membuang waktu.`,
        primaryFunnel: funnel,
        cta: funnel === 'BOFU' ? 'DM / Cek Offer' : 'Save & Share',
        productIds: defaultProductIds,
        status: 'ready',
      };
    });
    return {
      id: genId,
      pillarId: pilId,
      valueId: targetValue.id,
      name: genName,
      specificIdeas,
    };
  });

  const newPillar: IdeationPillar = {
    id: pilId,
    valueId: targetValue.id,
    name: extractedName,
    problemDomain: `Pendalaman topik ${extractedName} untuk ${tree.audience}`,
    generics,
  };

  const updatedTree: ContentIdeationTree = {
    ...tree,
    values: tree.values.map((v) =>
      v.id === targetValue.id ? { ...v, pillars: [...v.pillars, newPillar] } : v
    ),
  };

  const audit = computeIdeationAudit(updatedTree);
  return {
    updatedTree,
    replyText: `Siap! Pillar baru **${newPillar.name}** (${pilId}) sudah ditambahkan ke **${targetValue.name}** pada bagan **Content Ideation** di sebelah kanan (+${generics.length} Generic, +${addedIdeas} Specific Ideas).\n\n**Total Bagan Sekarang:** ${audit.valuesCount} Content Value • **${audit.pillarsCount} Pillar** • ${audit.genericsCount} Generic • **${audit.specificsCount} Specific Content**.`,
    addedPillars: 1,
    addedGenerics: generics.length,
    addedIdeas,
  };
}
