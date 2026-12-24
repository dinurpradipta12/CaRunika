# Aturan Kerja untuk Agent (WAJIB)

## Prinsip utama: perubahan minimal
- Kerjakan HANYA yang diminta di prompt. Jangan menambah fitur, redesign, atau "perbaikan sekalian".
- Jangan mengubah tampilan/UI/layout/teks/warna bagian yang tidak disebut di prompt.
- Dilarang rewrite total sebuah file atau komponen. Gunakan edit kecil yang tepat sasaran.
- Dilarang rename, memindah, atau menghapus file, komponen, atau route kecuali diminta.
- Dilarang refactor, merapikan format, atau mengganti library/dependency kecuali diminta.

## Area yang DILARANG disentuh kecuali diminta eksplisit
- Chat Assistant (`src/features/create-hub/*`, halaman `/create`, komponen chat dan prompt-nya)
- Halaman lain di luar tugas: Decks, Pipeline, Reels, Ideation, Analytics, Admin, Style
- Design system dan tema global (`src/styles/themes.css`, token warna)
- Supabase: migrasi lama, RLS, Edge Function (jangan ubah tanpa izin)

## Sebelum mengedit
1. Sebutkan file apa saja yang akan diubah dan kenapa.
2. Jika perubahan menyentuh lebih dari 3 file atau area di luar tugas, BERHENTI dan minta izin dulu.
3. Jika permintaan ambigu, tanya dulu. Jangan menebak lalu membangun besar.

## Saat mengedit
- Pertahankan gaya, struktur, dan penamaan yang sudah ada.
- Pakai CSS variable tema yang sudah ada. Jangan hardcode warna.
- Jangan menghapus fitur atau logika yang ada walau terlihat tidak terpakai.

## Setelah mengedit
- Jalankan: `pnpm typecheck && ./node_modules/.bin/vitest run tests/unit/managedAiAndVault.test.ts`
- Tampilkan `git diff --stat` dan jelaskan tiap file yang berubah.
- Jangan commit, deploy, atau push kecuali saya minta.
