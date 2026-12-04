import { describe, expect, it } from 'vitest';
import {
  buildCarouselAgentSystemPrompt,
  extractAgentReplyAndCarousel,
  isDiscussionFirstIntent,
} from '@/services/ai/agentSkills';
import {
  attachSubIdeasToTree,
  buildDrillDownSpecificPrompt,
  buildLineagePromptForScript,
  buildSpecificExpansionPrompt,
  completeMissingIdeationBranches,
  computeIdeationAudit,
  exportIdeationTreeToCsv,
  extractIdeationTreeFromReply,
  generateLocalDrillDownSubIdeas,
  generateLocalIdeationTree,
  isIdeationIntent,
  mergeExpandedSpecifics,
  parseDrillDownSubIdeas,
  resolveLineageForIdea,
  runLocalIdeationTurn,
} from '@/services/ai/ideationEngine';

describe('ideationEngine', () => {
  it('detects ideation intent cleanly without hijacking generic carousel topics', () => {
    expect(isIdeationIntent('/ideation')).toBe(true);
    expect(isIdeationIntent('Tolong buatkan content ideation 100 ide konten')).toBe(true);
    expect(isIdeationIntent('Susun content pillar untuk klinik gigi')).toBe(true);
    expect(isIdeationIntent('Strategi konten Instagram untuk UMKM')).toBe(false);
    expect(isIdeationIntent('Buatkan carousel 7 slide tentang copywriting')).toBe(false);
    expect(isIdeationIntent('Aku mau ngobrol dulu buat cari ide konten')).toBe(false);
    expect(isIdeationIntent('Yuk diskusi dulu soal ide konten buat akun kopi')).toBe(false);
  });

  it('generates >= 100 unique specific ideas (3x3x3x4 = 108) with confirmed product tracking', () => {
    const fullTree = generateLocalIdeationTree({
      mainNiche: 'Agency Digital Marketing',
      products: ['Audit Akun', 'Kelola Konten', 'Workshop Tim'],
      audience: 'Owner UMKM F&B',
      specificNiche: 'Owner UMKM F&B yang kesulitan konsisten membuat konten penarik leads',
      brandObjective: 'Inbound Leads & Konsultasi',
    });

    const audit = computeIdeationAudit(fullTree);
    expect(audit.valuesCount).toBe(3);
    expect(audit.pillarsCount).toBe(9);
    expect(audit.genericsCount).toBe(27);
    expect(audit.specificsCount).toBe(108);
    expect(fullTree.products.every((p) => p.confirmed !== false)).toBe(true);

    // Ensure unique titles across all 108 ideas
    const allTitles = fullTree.values.flatMap((v) =>
      v.pillars.flatMap((p) => p.generics.flatMap((g) => g.specificIdeas.map((s) => s.title)))
    );
    expect(new Set(allTitles).size).toBe(108);

    // Partial products (< 3) must mark missing slot confirmed: false rather than fabricating silent real product
    const partialTree = generateLocalIdeationTree({
      mainNiche: 'Skincare Lokal',
      products: ['Serum Niacinamide'],
      audience: 'Remaja & Dewasa Muda',
      specificNiche: 'Pemula skincare kulit berjerawat',
      brandObjective: 'Product Sales',
    });
    expect(partialTree.products.length).toBeGreaterThanOrEqual(3);
    expect(partialTree.products[0].confirmed).toBe(true);
    expect(partialTree.products[2].confirmed).toBe(false);
  });

  it('extracts ideation tree from XML tag, merges expanded specifics, resolves lineage, and exports formula-safe CSV', () => {
    const rawReply = `Ringkasan strategi siap dipakai.

<ideation_json>
{
  "planId": "PLAN-TEST-01",
  "mainNiche": "Klinik Gigi Modern",
  "products": [
    {"id": "P-01", "name": "Scaling Gigi", "confirmed": true},
    {"id": "P-02", "name": "Bleaching", "confirmed": true},
    {"id": "P-03", "name": "Behel Transparan", "confirmed": true}
  ],
  "specificNiche": "Pekerja muda yang takut sakit saat ke dokter gigi",
  "audience": "Pekerja Muda 23-35 tahun",
  "brandObjective": "Booking Konsultasi",
  "values": [
    {
      "id": "V-01",
      "name": "Edukasi",
      "percentage": 100,
      "funnelSplit": {"TOFU": 50, "MOFU": 30, "BOFU": 20},
      "pillars": [
        {
          "id": "PIL-001",
          "name": "Perawatan Rutin Tanpa Rasa Takut",
          "generics": [
            {
              "id": "G1-001",
              "name": "Mitos Scaling Gigi",
              "specificIdeas": [
                {
                  "id": "IDE-0001",
                  "title": "=Malas scaling bikin karang menumpuk",
                  "specificQuestion": "Apakah scaling mengikis enamel gigi?",
                  "angle": "Myth-Busting",
                  "keyMessage": "Scaling hanya mengangkat karang lunak & keras tanpa mengikis enamel.",
                  "primaryFunnel": "TOFU",
                  "cta": "Save sebelum jadwal cek gigi berikutnya."
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
</ideation_json>`;

    const extracted = extractIdeationTreeFromReply(rawReply);
    expect(extracted.ideationTree).not.toBeNull();
    expect(extracted.cleanReplyText).toContain('Ringkasan strategi siap dipakai.');

    const merged = mergeExpandedSpecifics(
      extracted.ideationTree!,
      'PIL-001',
      `\`\`\`json
      {
        "pillarId": "PIL-001",
        "generics": [
          {
            "genericId": "G1-001",
            "specificIdeas": [
              {
                "title": "Tanda karang gigi sudah perlu dibersihkan",
                "specificQuestion": "Kapan batas aman antar sesi scaling?",
                "angle": "Diagnostic Checklist",
                "keyMessage": "Idealnya setiap 6 bulan sekali.",
                "primaryFunnel": "MOFU",
                "cta": "Komen kapan terakhir kamu scaling."
              }
            ]
          }
        ]
      }
      \`\`\``
    );

    const auditAfter = computeIdeationAudit(merged);
    expect(auditAfter.specificsCount).toBe(2);

    const lineage = resolveLineageForIdea(merged, 'IDE-0001');
    expect(lineage).not.toBeNull();
    const prompt = buildLineagePromptForScript(lineage!, {
      platform: 'Instagram',
      mode: 'angles',
    });
    expect(prompt).toContain('Klinik Gigi Modern');
    expect(prompt).toContain('Perawatan Rutin Tanpa Rasa Takut');
    expect(prompt).toContain('Mitos Scaling Gigi');
    expect(prompt).toContain('<clarify_form>');

    const csv = exportIdeationTreeToCsv(merged);
    expect(csv).toContain("'=Malas scaling bikin karang menumpuk");
  });

  it('asks clarify_form on initial /ideation turn then builds 108-idea tree when answered', () => {
    const firstTurn = runLocalIdeationTurn({ userMessage: '/ideation' });
    expect(firstTurn.ideationTree).toBeNull();
    expect(firstTurn.clarifyQuestions?.length).toBeGreaterThanOrEqual(3);

    const secondTurn = runLocalIdeationTurn({
      userMessage: [
        '• Niche Utama & Posisi Brand: Konsultan Keuangan Pribadi',
        '• Minimal 3 Produk / Layanan Nyata: Audit Cashflow, Kelas Dana Darurat, Konsultasi Investasi',
        '• Brand Objective & Target Aksi: Trust & Inbound Leads',
        '• Skala Bagan Ide: Standar 108 Ide (3 Value × 3 Pillar × 3 Generic × 4 Specific)',
      ].join('\n'),
    });
    expect(secondTurn.ideationTree).not.toBeNull();
    expect(secondTurn.ideationTree!.mainNiche).toBe('Konsultan Keuangan Pribadi');
    expect(secondTurn.ideationTree!.products.map((p) => p.name)).toEqual([
      'Audit Cashflow',
      'Kelas Dana Darurat',
      'Konsultasi Investasi',
    ]);
    expect(secondTurn.ideationTree!.brandObjective).toBe('Trust & Inbound Leads');
    const audit = computeIdeationAudit(secondTurn.ideationTree!);
    expect(audit.specificsCount).toBe(108);
  });

  it('supports drill-down sub-ideas recursively for resolveLineageForIdea, audit, and CSV export', () => {
    const baseTree = generateLocalIdeationTree({
      mainNiche: 'Agency Digital Marketing',
      products: ['Audit Akun', 'Kelola Konten', 'Workshop Tim'],
      audience: 'Owner UMKM',
      specificNiche: 'Owner UMKM yang ingin naik leads',
      brandObjective: 'Inbound Leads',
    });

    const parentLineage = resolveLineageForIdea(baseTree, 'IDE-0001');
    expect(parentLineage).not.toBeNull();

    const localSubs = generateLocalDrillDownSubIdeas(parentLineage!, 4);
    expect(localSubs).toHaveLength(4);
    expect(localSubs[0].id).toBe('IDE-0001-1');

    const withSubs = attachSubIdeasToTree(baseTree, 'IDE-0001', localSubs);
    expect(computeIdeationAudit(withSubs).specificsCount).toBe(112);

    const nestedLineage = resolveLineageForIdea(withSubs, 'IDE-0001-3');
    expect(nestedLineage).not.toBeNull();
    expect(nestedLineage!.idea.title).toContain('skenario');

    const parsedCloudSubs = parseDrillDownSubIdeas(
      `\`\`\`json
      {
        "parentIdeaId": "IDE-0001",
        "subIdeas": [
          {"title": "Checklist audit metrik bio 5 menit", "primaryFunnel": "TOFU"}
        ]
      }
      \`\`\``,
      parentLineage!.idea
    );
    expect(parsedCloudSubs).toHaveLength(1);
    expect(parsedCloudSubs[0].id).toBe('IDE-0001-1');

    const csvWithSubs = exportIdeationTreeToCsv(withSubs);
    expect(csvWithSubs).toContain('IDE-0001-1');
  });

  it('recovers truncated unclosed <ideation_json>, strips raw JSON from chat, and completes to 100+ ideas', () => {
    const truncatedReply = `Strategi ini difokuskan pada konversi UMKM menjadi klien loyal.

Catatan Audit Jumlah Ide:
* Total: 108 Ide Unik
<ideation_json>
{
  "schemaVersion": "1.0",
  "planId": "PLAN-2026-COZEL-01",
  "mainNiche": "Digital Marketing & Agency untuk UMKM",
  "products": [
    {"id": "P-01", "name": "Paket Audit Akun", "confirmed": true},
    {"id": "P-02", "name": "Jasa Kelola Konten Bulanan", "confirmed": true},
    {"id": "P-03", "name": "Workshop Tim In-House", "confirmed": true}
  ],
  "specificNiche": "Pemilik UMKM yang ingin meningkatkan penjualan online namun bingung dengan algoritma",
  "audience": "Pemilik UMKM (F&B, Fashion, Jasa)",
  "brandObjective": "Trust & Inbound Leads (DM / Konsultasi)",
  "targetCounts": {"pillarsPerValue": 3, "genericsPerPillar": 3, "specificsPerGeneric": 4},
  "values": [
    {
      "id": "V-01",
      "name": "Edukasi",
      "percentage": 45,
      "funnelSplit": {"TOFU": 20, "MOFU": 20, "BOFU": 5},
      "pillars": [
        {
          "id": "PIL-001",
          "name": "Strategi Konten & Algoritma",
          "generics": [
            {
              "id": "G1-001",
              "name": "Membaca Sinyal Algoritma",
              "specificIdeas": [
                {"id": "IDE-0001", "title": "3 Indikator Awal yang Menentukan Reach", "primaryFunnel": "TOFU", "productIds": ["P-01"]},
                {"id": "IDE-0002", "title": "Kenapa Reels Kamu Dikubur?", "primaryFunnel": "TOFU", "productIds": ["P-01"]},
                {"id": "IDE-0003", "title": "Cara Menghitung Kualitas Audiensmu", "primaryFunnel": "MOFU", "productIds": ["P-01"]},
                {"id": "IDE-0004", "title": "Reset Akun yang Stagnan", "primaryFunnel": "MOFU", "productIds": ["P-01"]}
              ]
            },
            {
              "id": "G1-002",
              "name": "Penyusunan Kalender Konten",
              "specificIdeas": [
                {"id": "IDE-0005", "title": "Rumus 3-2-1 untuk Konten Harian", "primaryFunnel": "TOFU", "productIds": ["P-02"]},
                {"id": "IDE-0006", "title": "Menemukan 10 Ide Konten dari 1 Produk", "primaryFunnel": "MOFU", "productIds": ["P-02"]},
                {"id": "IDE-0007", "title": "Kesalahan Fatal dalam Batch Content", "angle": "Ketiadaan human touch saat produksi massal`;

    const extracted = extractIdeationTreeFromReply(truncatedReply);
    expect(extracted.wasTruncated).toBe(true);
    expect(extracted.ideationTree).not.toBeNull();
    expect(extracted.cleanReplyText).not.toContain('<ideation_json>');
    expect(extracted.cleanReplyText).not.toContain('"mainNiche"');
    expect(extracted.cleanReplyText).toContain('Strategi ini difokuskan pada konversi UMKM');

    const recovered = extracted.ideationTree!;
    expect(recovered.mainNiche).toBe('Digital Marketing & Agency untuk UMKM');
    expect(recovered.products).toHaveLength(3);

    const completed = completeMissingIdeationBranches(recovered, { fillFallbackSpecifics: true });
    const audit = computeIdeationAudit(completed);
    expect(audit.valuesCount).toBe(3);
    expect(audit.pillarsCount).toBe(9);
    expect(audit.genericsCount).toBe(27);
    expect(audit.specificsCount).toBe(108);

    const firstIdea = resolveLineageForIdea(completed, 'IDE-0001');
    expect(firstIdea?.idea.title).toBe('3 Indikator Awal yang Menentukan Reach');
    const sixthIdea = resolveLineageForIdea(completed, 'IDE-0006');
    expect(sixthIdea?.idea.title).toBe('Menemukan 10 Ide Konten dari 1 Produk');
  });

  it('preserves USP, audience, few-shot anchors, and contextual fallbacks across deeper ideation expansion', () => {
    const animeRaw = `<ideation_json>
{
  "planId": "PLAN-ANIME-01",
  "mainNiche": "Edukasi Social Media Strategy",
  "products": [
    {"id": "P-01", "name": "Kelas Content System", "confirmed": true},
    {"id": "P-02", "name": "Audit Akun 1-on-1", "confirmed": true},
    {"id": "P-03", "name": "Template Hook Notion", "confirmed": true}
  ],
  "specificNiche": "Kreator & UMKM yang ingin belajar strategi sosmed dengan analogi anime shonen agar mudah paham",
  "audience": "Kreator pemula & pecinta anime usia 18-30",
  "brandObjective": "Trust & Pendaftaran Kelas",
  "targetCounts": {"pillarsPerValue": 3, "genericsPerPillar": 3, "specificsPerGeneric": 4},
  "values": [
    {
      "id": "V-01",
      "name": "Edukasi",
      "percentage": 50,
      "pillars": [
        {
          "id": "PIL-001",
          "name": "Fondasi Funnel & Hook",
          "problemDomain": "Konten sepi view karena pembukaan lemah",
          "generics": [
            {
              "id": "G1-001",
              "name": "Strategi Retention 3 Detik Awal",
              "specificIdeas": [
                {
                  "id": "IDE-0001",
                  "title": "Hukum 3 Detik Pertama ala Gear 5 Luffy saat Buka Reels",
                  "specificQuestion": "Kenapa opening yang langsung memecah pola menaikkan retention?",
                  "angle": "Analogi Gear 5 One Piece",
                  "keyMessage": "Hook visual + ketegangan di detik 0-3 mengunci perhatian penonton.",
                  "primaryFunnel": "TOFU",
                  "cta": "Save sebelum bikin Reels."
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
</ideation_json>`;

    const extracted = extractIdeationTreeFromReply(animeRaw);
    expect(extracted.ideationTree).not.toBeNull();
    const tree = extracted.ideationTree!;

    const expansionPrompt = buildSpecificExpansionPrompt(
      tree,
      tree.values[0],
      tree.values[0].pillars[0],
      4,
      'USP aku adalah edukasi socmed pakai analogi anime Naruto & One Piece'
    );
    expect(expansionPrompt).toContain('Kreator pemula & pecinta anime usia 18-30');
    expect(expansionPrompt).toContain('Konten sepi view karena pembukaan lemah');
    expect(expansionPrompt).toContain('analogi anime Naruto & One Piece');
    expect(expansionPrompt).toContain('Hukum 3 Detik Pertama ala Gear 5 Luffy saat Buka Reels');
    expect(expansionPrompt).toContain('ATURAN KETAT ANTI-DRIFT');

    const lineage = resolveLineageForIdea(tree, 'IDE-0001')!;
    const drillPrompt = buildDrillDownSpecificPrompt(
      lineage,
      4,
      'Tetap pakai metafora jurus anime'
    );
    expect(drillPrompt).toContain('Analogi Gear 5 One Piece');
    expect(drillPrompt).toContain('Tetap pakai metafora jurus anime');
    expect(drillPrompt).toContain('DILARANG melebar menjadi tips generik');

    const completed = completeMissingIdeationBranches(tree, { fillFallbackSpecifics: true });
    const firstGenIdeas = completed.values[0].pillars[0].generics[0].specificIdeas;
    expect(firstGenIdeas).toHaveLength(4);
    for (const item of firstGenIdeas.slice(1)) {
      expect(item.title).toContain('Strategi Retention 3 Detik Awal');
      expect(item.title.toLowerCase()).toContain('analogi anime shonen');
    }
  });

  it('keeps Cozel Assistant in natural discussion-first mode before jumping to forms or ideation', () => {
    expect(isDiscussionFirstIntent('Aku mau ngobrol dulu buat cari ide konten')).toBe(true);
    expect(isDiscussionFirstIntent('Yuk diskusi dulu soal ide buat akun kopi')).toBe(true);
    expect(isDiscussionFirstIntent('Langsung buatkan carousel 7 slide tentang copywriting')).toBe(false);

    const sysPrompt = buildCarouselAgentSystemPrompt({
      skills: [],
      customWritingStyle: '',
    });
    expect(sysPrompt).toContain('DISCUSSION-FIRST');

    const replyWithQuestions =
      'Menarik banget tuh! Sebelum pilih topik, aku tanya ringan dulu:\n1. Audiensmu kebanyakan pemula atau udah jalan?\n2. Mau fokus cerita pengalaman atau edukasi santai?';
    const suppressed = extractAgentReplyAndCarousel(replyWithQuestions, {
      suppressProseClarifyForm: true,
    });
    expect(suppressed.clarifyQuestions).toHaveLength(0);
    expect(suppressed.carouselPayload).toBeNull();
  });
});
