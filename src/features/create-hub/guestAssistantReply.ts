/**
 * Generates zero-API contextual responses for unauthenticated guests on Create Hub,
 * guiding visitors directly to the Login modal to connect AI API & save work.
 */
export function buildGuestChatReply(userMessage: string): string {
  const clean = userMessage.trim();
  const lower = clean.toLowerCase();

  const isGreeting =
    /^(halo|hai|hi|hello|hey|yo|p|pagi|siang|sore|malam|assalamualaikum|tes|test)(\s+.*)?$/i.test(
      clean
    ) && clean.split(/\s+/).length <= 5;

  if (isGreeting) {
    return (
      'Halo! Selamat datang di **Cozel**.\n\n' +
      'Saat ini Anda sedang berada di **Mode Tamu** dan belum terhubung ke akun maupun API AI. ' +
      'Di sini Anda bisa mengenal alur kerja Cozel (mulai dari Carousel, Threads, LinkedIn, Reels Script, hingga Content Ideation).\n\n' +
      'Untuk mulai ngobrol dengan Cozel Assistant, menghubungkan API token AI, dan menyimpan hasil ke workspace Anda, silakan masuk terlebih dahulu ya!'
    );
  }

  if (lower.startsWith('/')) {
    const cmd = lower.split(/\s+/)[0];
    return (
      `Perintah **${cmd}** baru bisa dijalankan setelah Anda masuk dan menghubungkan akun ke Cozel.\n\n` +
      'Silakan klik tombol **Masuk / Login Sekarang** di bawah untuk membuka Cozel Assistant secara penuh.'
    );
  }

  const snippet = clean.length > 90 ? `${clean.slice(0, 87).trim()}...` : clean;

  if (/\b(threads|tweet)\b/i.test(lower)) {
    return (
      `Topik yang menarik untuk **Threads**: *"${snippet}"*\n\n` +
      'Karena Anda belum login dan belum terhubung ke API AI, Cozel belum bisa memproduksi script Threads serta menyimpannya ke Decks. ' +
      'Silakan masuk terlebih dahulu lewat tombol di bawah untuk langsung generate konten Anda!'
    );
  }

  if (/\b(linkedin)\b/i.test(lower)) {
    return (
      `Ide bagus untuk **LinkedIn**: *"${snippet}"*\n\n` +
      'Saat ini Anda masih dalam Mode Tamu sehingga Cozel belum terhubung ke API AI untuk menyusun tulisan panjang LinkedIn. ' +
      'Klik **Masuk / Login Sekarang** di bawah agar Assistant bisa langsung memproses brief ini.'
    );
  }

  if (/\b(ide|ideation|pilar|pillar|timeline|kalender|jadwal)\b/i.test(lower)) {
    return (
      `Menarik sekali rencana ideasi soal *"${snippet}"*!\n\n` +
      'Fitur **Content Ideation & Timeline** membutuhkan sesi akun yang aktif agar ratusan ide dan jadwal konten Anda bisa diproses AI serta tersimpan rapi. ' +
      'Yuk masuk terlebih dahulu lewat tombol di bawah.'
    );
  }

  if (/\b(reels|tiktok|video|script|teleprompter)\b/i.test(lower)) {
    return (
      `Konsep video/Reels tentang *"${snippet}"* siap digarap!\n\n` +
      'Untuk menyusun hook, scene per detik, dan menyimpannya ke Reels Studio, Cozel memerlukan login akun & koneksi API AI terlebih dahulu. ' +
      'Klik tombol **Masuk / Login Sekarang** di bawah ya.'
    );
  }

  return (
    `Menarik sekali topik Anda tentang *"${snippet}"*!\n\n` +
    'Saat ini Anda sedang berada di **Mode Tamu** sehingga Cozel belum terhubung ke API AI dan data belum bisa disimpan. ' +
    'Silakan klik **Masuk / Login Sekarang** di bawah untuk menghubungkan akun Anda dan langsung menyusun konten bersama Cozel Assistant.'
  );
}
