import { expect, test } from '@playwright/test';

const USER_AI_CSV_8_SLIDES = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,1,cover,"Lelaki Juga Bisa Lelah. Tapi Sering Kali, Dia Tidak Punya Pilihan Untuk Berhenti.","Ada banyak hal yang harus dipikirkan, banyak tanggung jawab yang harus diselesaikan, dan banyak perasaan yang akhirnya hanya disimpan sendiri.","Untuk setiap lelaki yang sedang berjuang diam-diam.","Emotional editorial photography, sosok lelaki duduk sendiri membelakangi kamera, suasana rumah yang tenang, cinematic dan understated","A cinematic editorial photograph of an Indonesian man in his early 30s sitting alone at the edge of his bed, back facing the camera, dim morning light entering through a window, modest contemporary home, introspective atmosphere, muted neutral tones, realistic photography, vertical 4:5 composition",editorial-cover,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,2,content,"Sejak Kapan Lelaki Harus Selalu Kuat?","Seolah-olah menjadi lelaki berarti harus selalu punya jawaban. Harus tahu jalan keluar. Harus bisa diandalkan. Tidak boleh terlihat bingung, apalagi mengeluh.","Padahal, lelaki juga manusia. Bukan mesin yang selalu bisa bekerja tanpa istirahat.","Editorial typography dengan kalimat utama berukuran besar dan ruang kosong yang luas",,big-typography,#FFFFFF
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,3,content,"Ada Tagihan yang Tidak Bisa Menunggu.","Ada kebutuhan rumah yang harus dipenuhi. Ada anak yang perlu diperhatikan. Ada pasangan yang juga punya harapan. Ada masa depan keluarga yang terus dipikirkan.","Bahkan ketika dirinya sendiri sedang tidak baik-baik saja.","Visual keseharian lelaki menghitung pengeluaran rumah tangga di meja makan pada malam hari","Realistic documentary style photograph of an Indonesian father sitting at a dining table late at night, reviewing household bills and expenses with a calculator and notebook, warm dim home lighting, tired but focused expression, authentic middle-class family home, cinematic editorial photography, vertical 4:5",image-text,#F8F7F4
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,4,quote,"Yang Paling Melelahkan Kadang Bukan Pekerjaannya.","Tapi perasaan bahwa semuanya harus bisa dia tanggung sendiri. Tidak boleh gagal. Tidak boleh mengecewakan. Tidak boleh terlihat rapuh.","Karena ada orang-orang yang menggantungkan harapan kepadanya.","Quote editorial dengan tipografi dominan, penekanan pada kalimat tentang menanggung semuanya sendiri",,quote,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,5,content,"Tapi Siapa yang Bertanya, 'Kamu Baik-Baik Saja?'","Kadang lelaki pulang ke rumah dengan kepala penuh masalah, tetapi tetap berusaha tersenyum. Tetap bercanda dengan anak. Tetap menemani pasangan. Seolah hari itu tidak terjadi apa-apa.","Bukan karena tidak punya beban. Mungkin hanya belum tahu harus bercerita kepada siapa.","Foto candid seorang ayah bermain bersama anak di ruang keluarga, kontras antara kehangatan keluarga dan kelelahan yang tersembunyi","Authentic cinematic photograph of an Indonesian father playing gently with his toddler in a modest living room after work, subtle tiredness in his face but genuine affection, warm natural lighting, intimate documentary photography, realistic family moment, vertical 4:5",image-text,#FFFFFF
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,6,content,"Ingat, Kuat Bukan Berarti Harus Memendam Semuanya.","Kamu boleh lelah. Boleh bingung. Boleh merasa gagal. Boleh mengambil waktu untuk beristirahat. Dan tidak ada salahnya meminta bantuan ketika memang sudah tidak sanggup sendirian.","Menjadi kepala keluarga bukan berarti harus menjadi manusia tanpa batas.","Minimal editorial layout dengan tiga frasa pendek yang ditonjolkan: boleh lelah, boleh bercerita, boleh meminta bantuan",,numbered-list,#F8F7F4
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,7,content,"Keluarga Tidak Selalu Membutuhkan Lelaki yang Sempurna.","Kadang mereka hanya membutuhkan lelaki yang tetap mau berusaha, mau belajar, mau hadir, dan mau tumbuh bersama. Bukan seseorang yang selalu punya segalanya, tetapi seseorang yang tidak berhenti mencoba.","Jangan lupa, kamu juga bagian dari keluarga yang perlu dijaga.", "Foto siluet ayah dan keluarga berjalan bersama saat senja, suasana hangat, optimistis dan penuh harapan","Emotional cinematic photograph of an Indonesian father walking hand in hand with his wife and young child during sunset, seen from behind, warm golden hour light, peaceful neighborhood setting, feeling of togetherness and hope, natural realistic photography, vertical 4:5",full-image,#F4EFE6
"Di Balik Lelaki yang Selalu Terlihat Kuat",Instagram,8,cta,"Untuk Semua Lelaki yang Sedang Berjuang: Tetap Kuat, Ya.","Mungkin hari ini belum sesuai harapan. Mungkin ada banyak hal yang belum selesai. Tapi terima kasih karena masih bertahan, masih berusaha, dan masih memberikan yang terbaik untuk keluarga.","Kuat-kuat untuk semua kepala keluarga di luar sana. Kalau kamu mengenal lelaki yang sedang berjuang, kirimkan postingan ini untuknya.","Closing editorial dengan tipografi kuat, latar gelap, sederhana, hangat dan emosional","Minimal cinematic editorial background, silhouette of an Indonesian man standing near a window at dawn looking toward soft sunlight, dark charcoal and warm muted tones, hopeful atmosphere, elegant understated composition, generous negative space for typography, vertical 4:5",cta-closing,#1F2933`;

test.describe('Carousel Studio Direct-to-Carousel E2E', () => {
  test('full 3-screen workflow: onboarding, CSV-to-Deck Stage, 1-click export, on-demand Focus Editor, Decks, Templates & Fonts & Settings Drawer', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    // 1. Welcome Modal & Editorial Paper Hero Greeting
    const welcomeDialog = page.locator('dialog.cs-welcome-dialog');
    await expect(welcomeDialog).toBeVisible();
    const box = await welcomeDialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(400);
    expect(box!.y).toBeLessThanOrEqual(80);

    const nameInput = page.getByPlaceholder('Enter your name...');
    await nameInput.fill('Dinur');
    await nameInput.press('Enter');
    await expect(welcomeDialog).toBeHidden();

    // First-time Setup Tutorial popup opens after onboarding and stays dismissed on reload
    const tutorialDialog = page.getByRole('dialog', { name: /Siapkan Workspace Sebelum Mulai Berkarya/i });
    await expect(tutorialDialog).toBeVisible();
    await expect(tutorialDialog.getByText('Hubungkan API Key AI')).toBeVisible();
    await tutorialDialog.getByRole('button', { name: 'Lewati', exact: true }).click();
    await expect(tutorialDialog).toBeHidden();

    await expect(page.getByRole('heading', { name: /Dinur!/i })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: /Dinur!/i })).toBeVisible();
    await expect(page.getByText('Welcome to Cozel - Content System Management')).toBeHidden();
    await expect(tutorialDialog).toBeHidden();

    // Top Bar minimal 3-item navigation & Prompt Copy
    await expect(page.getByRole('link', { name: 'Create', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Decks', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /Templates & Fonts/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy Prompt', exact: true })).toBeVisible();

    // 2. Sidebar removed, Live Preview right pane waits for script before rendering slides
    await expect(page.getByLabel('Assistant Shortcuts')).toBeHidden();
    const previewRegion = page.getByRole('region', { name: 'Live carousel preview' });
    await expect(previewRegion).toBeVisible();
    await expect(page.getByText('Menunggu Script', { exact: true })).toBeVisible();
    await expect(page.getByText('Live Preview Belum Aktif')).toBeVisible();

    await page.getByRole('button', { name: 'Add attachment' }).click();
    await expect(page.getByRole('menuitem', { name: /Input Script Manual/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Upload CSV \/ File/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Batch Multi-Deck CSV/i })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Select AI model' }).click();
    await expect(page.getByRole('menuitemradio', { name: /Cozel Agent/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Hubungkan AI Lain di Settings/i })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Select AI role' }).click();
    await expect(page.getByRole('menuitemradio', { name: /Brand Storyteller/i })).toBeVisible();
    await page.keyboard.press('Escape');

    const chatBox = page.getByLabel('Paste CSV, TXT, or JSON script');
    await chatBox.fill('haloo');
    await chatBox.press('Enter');
    await expect(page.getByText(/mau bahas topik apa/i)).toBeVisible();

    await chatBox.fill('/prompt');
    await chatBox.press('Enter');
    await expect(page.getByText('Prompt Lengkap Siap Salin')).toBeVisible();
    await expect(page.getByRole('button', { name: /Salin Prompt Lengkap/i })).toBeVisible();

    // Direct CSV-to-Carousel Generation with Live Carousel Preview on Right (/)
    await page.getByRole('button', { name: 'Sample TXT' }).click();
    await expect(page.getByText('Detected: TXT')).toBeVisible();

    // Paste 8-slide CSV right after Sample TXT -> auto-detects CSV & renders live preview on right
    await chatBox.fill(USER_AI_CSV_8_SLIDES);
    await expect(page.getByText('Detected: CSV')).toBeVisible();
    await expect(page.getByText(/8 slides • Di Balik Lelaki yang Selalu Terlihat Kuat/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next preview slide' })).toBeVisible();

    // Verify Live Preview slide image fits cleanly inside the carousel region with no top/bottom cropping
    const previewImg = previewRegion.locator('img').first();
    await expect(previewImg).toBeVisible();
    const regionBox = await previewRegion.boundingBox();
    const imgBox = await previewImg.boundingBox();
    expect(regionBox).not.toBeNull();
    expect(imgBox).not.toBeNull();
    expect(imgBox!.y).toBeGreaterThanOrEqual(regionBox!.y - 2);
    expect(imgBox!.y + imgBox!.height).toBeLessThanOrEqual(regionBox!.y + regionBox!.height + 2);

    await page.getByRole('button', { name: 'Next preview slide' }).click();
    await expect(page.getByRole('button', { name: 'Preview slide 2' })).toHaveAttribute('aria-current', 'true');
    await expect(page.getByText(/Validation Diagnostics/i)).toBeHidden();
    await page.getByRole('radio', { name: /Espresso Highlight/i }).click();

    await page.getByRole('button', { name: /Generate 8 Slides/i }).click();

    // 3. Lands directly on Screen 2: Deck Review & 1-Click Export Stage (/deck/:id)
    await expect(page).toHaveURL(/\/deck\//);
    await expect(page.getByText(/Slide 1 dari 8/i)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Di Balik Lelaki yang Selalu Terlihat Kuat', exact: true })
    ).toBeVisible();

    // Live-switch reference theme on Deck Stage
    await page.getByRole('button', { name: 'Obsidian Swiss', exact: true }).click();
    await expect(page.getByText(/Slide 1 dari 8/i)).toBeVisible();
    await page.getByRole('button', { name: 'Aura Gradient Serif', exact: true }).click();

    // Footer branding text, alignment (Tengah / Kanan), and synced Brand Logo upload across all slides
    const footerInput = page.getByLabel('Footer branding text');
    await footerInput.fill('@dinur.studio • Brand Note');
    await page.getByRole('button', { name: 'Tengah', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Tengah', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Kanan', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Kanan', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await page.getByLabel('Upload brand logo').setInputFiles({
      name: 'brand-logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><rect width="120" height="40" rx="8" fill="#111111"/><text x="60" y="25" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="14">BRAND</text></svg>'
      ),
    });
    await expect(page.getByText(/Logo disinkronkan ke semua slide/i)).toBeVisible();
    await page.getByLabel('Brand logo placement').selectOption('footer');
    await page.getByLabel('Brand logo placement').selectOption('top-right');

    // Toggle Grid view and back to Filmstrip
    await page.getByRole('button', { name: 'Grid', exact: true }).click();
    await expect(page.getByAltText(/^Slide 8:/i)).toBeVisible();
    await page.getByRole('button', { name: 'Filmstrip', exact: true }).click();

    // Quality Checker on Deck Stage
    await page.getByRole('button', { name: /Siap Export|Quality/i }).click();
    await expect(page.getByText('Carousel Quality Checker')).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    // 1-Click ZIP & PDF Exports directly from Deck Stage Bottom Dock
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download ZIP' }).click(),
    ]);
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);

    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export PDF' }).click(),
    ]);
    expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);

    // Advanced Export Modal (single slide PNG)
    await page.getByRole('button', { name: 'Options', exact: true }).click();
    await expect(page.getByText('Advanced Export Center')).toBeVisible();
    await page.getByRole('button', { name: /^png$/i }).click();
    await page.getByRole('button', { name: /Current \(#1\)/i }).click();
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export 1 Slide/i }).click(),
    ]);
    expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    // Select Slide 8 via Carousel marker and open on-demand Focus Canvas Editor (?slide=7)
    await page.getByRole('button', { name: 'Go to slide 8' }).click();
    await expect(page.getByRole('status')).toHaveText('Slide 8 dari 8');
    await page.getByRole('button', { name: /Fine-Tune di Editor/i }).click();

    // 4. Screen 3: Focus Canvas Editor (/editor/:id)
    await expect(page).toHaveURL(/\/editor\//);
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.getByText(/Slide 8 of 8/i)).toBeVisible();
    await expect(page.getByLabel('Active Layout')).toHaveValue('cta-closing');

    await page.getByRole('button', { name: 'Elements' }).click();
    await page.getByRole('button', { name: 'Add Text Label' }).click();
    await expect(page.getByLabel('Text content')).toHaveValue('KICKER OR TAG');
    await page.getByRole('button', { name: 'Undo' }).click();

    await page.getByRole('button', { name: 'Back to Deck' }).click();
    await expect(page).toHaveURL(/\/deck\//);

    // 5. Decks Gallery, Templates & Fonts, Settings Slide-Over Drawer
    await page.getByRole('link', { name: 'Decks', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your Decks' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Di Balik Lelaki yang Selalu Terlihat Kuat' })
    ).toBeVisible();

    await page.getByRole('link', { name: /Templates & Fonts/i }).click();
    await expect(page.getByRole('heading', { name: /Templates & Fonts/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Obsidian Swiss' })).toBeVisible();
    await page.getByRole('button', { name: 'Fonts', exact: true }).click();
    await expect(page.getByText(/Upload Custom Font/i)).toBeVisible();

    await page.getByRole('button', { name: /Workspace Settings/i }).click();
    await expect(page.locator('dialog.cs-drawer-dialog')).toBeVisible();
    await page.getByRole('button', { name: /^Dark\b/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: /AI & Sync/i }).click();
    await expect(page.getByRole('textbox', { name: 'Google Gemini API Key' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Upload SKILL\.md/i })).toBeVisible();
    await page.getByRole('button', { name: 'Close settings' }).click();

    expect(pageErrors).toEqual([]);
  });
});
