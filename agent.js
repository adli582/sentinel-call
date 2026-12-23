// Sentinel Call — scam/phishing triage voice agent (EN + Bahasa Indonesia).
// Deterministic rule engine always works offline ($0). If OPENAI_API_KEY is
// set, an OpenAI-compatible LLM enriches the reply; rules still own the verdict.
'use strict';

const SIGNALS = [
  { id: 'otp_request', w: 35, en: 'asks for a one-time code / OTP', idn: 'meminta kode OTP',
    re: /\b(otp|one[- ]time (code|password)|verification code|kode (otp|verifikasi)|pin\b)/i },
  { id: 'urgency', w: 15, en: 'creates urgency / threat', idn: 'mendesak / mengancam',
    re: /\b(urgent|immediately|right now|account (will be )?(blocked|closed|frozen)|segera|sekarang juga|akun.*(diblokir|ditutup|dibekukan)|hari ini juga)\b/i },
  { id: 'link', w: 20, en: 'pushes a link to click', idn: 'menyuruh klik tautan',
    re: /(https?:\/\/|www\.|\.click\b|\.xyz\b|\.top\b|klik (link|tautan)|click (the |a )?link)/i },
  { id: 'apk', w: 30, en: 'sends an APK / app file to install', idn: 'mengirim file APK untuk dipasang',
    re: /\b(apk|install (this|the) app|pasang aplikasi|unduh aplikasi|file undangan)\b/i },
  { id: 'transfer', w: 25, en: 'asks for a transfer / top-up / fee', idn: 'meminta transfer / top-up / biaya',
    re: /\b(transfer|top ?up|send money|pay (a )?fee|kirim uang|transfer dulu|bayar biaya|deposit)\b/i },
  { id: 'impersonation', w: 20, en: 'claims to be bank / police / official', idn: 'mengaku bank / polisi / petugas',
    re: /\b(bank|police|officer|customs|tax office|petugas|polisi|bea cukai|pajak|kurir|ekspedisi|cs bank|customer service)\b/i },
  { id: 'prize', w: 20, en: 'prize / lottery / giveaway hook', idn: 'iming-iming hadiah / undian',
    re: /\b(won|winner|prize|lottery|giveaway|menang|hadiah|undian|berhadiah)\b/i },
  { id: 'secrecy', w: 15, en: 'asks to keep it secret / stay on the line', idn: 'meminta rahasia / jangan tutup telepon',
    re: /\b(don'?t tell|keep (it )?secret|stay on the line|jangan bilang|rahasia|jangan tutup)\b/i },
  { id: 'remote_access', w: 30, en: 'asks for screen-share / remote access', idn: 'meminta screen-share / akses jarak jauh',
    re: /\b(screen ?share|anydesk|teamviewer|remote access|berbagi layar)\b/i },
  { id: 'crypto', w: 15, en: 'crypto investment promise', idn: 'janji investasi kripto',
    re: /\b(crypto|bitcoin|usdt|investment profit|investasi|keuntungan pasti|profit)\b/i },
];

function detectLang(text) {
  return /\b(saya|aku|dia|mereka|meminta|menyuruh|mengaku|telepon|pesan|uang|akun|jangan|tolong|tadi|kemarin)\b/i.test(text) ? 'id' : 'en';
}

function assess(text) {
  const hits = SIGNALS.filter(s => s.re.test(text || ''));
  const score = Math.min(100, hits.reduce((a, s) => a + s.w, 0));
  const verdict = score >= 50 ? 'HIGH' : score >= 25 ? 'MEDIUM' : score > 0 ? 'LOW' : 'UNKNOWN';
  return { score, verdict, hits: hits.map(h => h.id) };
}

const Q = {
  en: [
    'Tell me what happened. Who contacted you, and what exactly did they ask you to do?',
    'Did they ask for a code, a transfer, or to click a link or install an app?',
    'Have you already sent money, shared a code, or installed anything? Answer yes or no.',
  ],
  id: [
    'Ceritakan kejadiannya. Siapa yang menghubungi, dan apa persisnya yang mereka minta?',
    'Apakah mereka meminta kode, transfer, atau menyuruh klik tautan / pasang aplikasi?',
    'Apakah Anda sudah mengirim uang, memberi kode, atau memasang sesuatu? Jawab ya atau tidak.',
  ],
};

function verdictText(lang, a, acted) {
  const reasons = a.hits.map(id => {
    const s = SIGNALS.find(x => x.id === id);
    return lang === 'id' ? s.idn : s.en;
  });
  if (lang === 'id') {
    let t = `Penilaian Sentinel: risiko ${a.verdict === 'HIGH' ? 'TINGGI' : a.verdict === 'MEDIUM' ? 'SEDANG' : a.verdict === 'LOW' ? 'RENDAH' : 'BELUM JELAS'} (${a.score} dari 100).`;
    if (reasons.length) t += ` Tanda bahaya: ${reasons.join('; ')}.`;
    t += acted
      ? ' Segera hubungi bank lewat nomor resmi di kartu, minta blokir, ganti kata sandi dari perangkat lain, dan simpan bukti. Jangan hubungi nomor pelaku lagi.'
      : ' Jangan transfer, jangan beri kode apa pun, jangan klik tautan itu. Hubungi pihak resmi lewat nomor di kartu atau aplikasi resmi, bukan nomor dari pesan itu.';
    t += ' Saya kirim ringkasan ini lewat SMS. Ada lagi yang mau ditanyakan?';
    return t;
  }
  let t = `Sentinel verdict: ${a.verdict} risk, ${a.score} out of 100.`;
  if (reasons.length) t += ` Red flags: ${reasons.join('; ')}.`;
  t += acted
    ? ' Call your bank now on the official number on your card, ask for a freeze, change passwords from another device, and keep the evidence. Do not contact the scammer again.'
    : ' Do not transfer money, do not share any code, and do not click that link. Contact the real organisation via the number on your card or its official app, never the number in the message.';
  t += ' I will text you this summary by SMS. Anything else?';
  return t;
}

// One call session: 3 structured questions, then verdict. Free-form turns after.
function createSession() {
  return { step: 0, lang: 'en', transcript: [], assessment: null, acted: false, done: false };
}

function nextTurn(session, utterance) {
  const text = (utterance || '').trim();
  if (text) {
    session.transcript.push(text);
    if (session.step === 0) session.lang = detectLang(text);
  }
  const lang = session.lang;
  if (/^(bye|goodbye|done|thanks|thank you|selesai|terima kasih|cukup)\b/i.test(text) && session.done) {
    return { reply: lang === 'id' ? 'Tetap waspada. Sampai jumpa.' : 'Stay safe. Goodbye.', end: true };
  }
  if (session.step < 2) {
    session.step += 1;
    return { reply: Q[lang][session.step], end: false };
  }
  if (session.step === 2) {
    session.acted = /\b(yes|ya|sudah|already|i did|terlanjur)\b/i.test(text) && !/\b(no|tidak|belum|not yet)\b/i.test(text);
    session.assessment = assess(session.transcript.join(' '));
    session.step = 3; session.done = true;
    return { reply: verdictText(lang, session.assessment, session.acted), end: false, sms: true };
  }
  // Follow-ups: re-assess with new detail.
  session.assessment = assess(session.transcript.join(' '));
  return { reply: verdictText(lang, session.assessment, session.acted), end: false, sms: true };
}

async function llmReply(session, utterance) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch((process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1') + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        max_tokens: 160,
        messages: [
          { role: 'system', content: 'You are Sentinel Call, a calm scam-triage hotline. Reply in the caller language (English or Bahasa Indonesia), max 3 short spoken sentences, no markdown. Never ask for OTP/PIN/password. Give concrete containment steps.' },
          { role: 'user', content: session.transcript.join('\n') + '\nCaller: ' + utterance },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j.choices?.[0]?.message?.content?.trim() || null;
  } catch { return null; }
}

module.exports = { assess, detectLang, createSession, nextTurn, verdictText, llmReply, SIGNALS };
