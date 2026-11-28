import { describe, expect, it } from 'vitest';
import {
  attachSubIdeasToTree,
  buildLineagePromptForScript,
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
});
