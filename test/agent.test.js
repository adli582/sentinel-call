'use strict';
const assert = require('assert');
const { assess, detectLang, createSession, nextTurn } = require('../agent');
const { twiml } = require('../server');

// Classic bank-OTP phishing -> HIGH
let a = assess('Someone claiming to be my bank said my account will be blocked unless I share the OTP code and click a link right now');
assert.strictEqual(a.verdict, 'HIGH', JSON.stringify(a));
assert.ok(a.hits.includes('otp_request') && a.hits.includes('link'));

// Indonesian APK invitation scam -> HIGH, lang id
const idText = 'Dia mengaku kurir ekspedisi, menyuruh saya pasang aplikasi dari file undangan APK, katanya paket saya tertahan';
assert.strictEqual(detectLang(idText), 'id');
a = assess(idText);
assert.strictEqual(a.verdict, 'HIGH', JSON.stringify(a));

// Benign -> UNKNOWN/LOW
a = assess('My friend called to ask about lunch tomorrow');
assert.ok(a.score < 25, JSON.stringify(a));

// Full session EN: 3 questions then verdict + sms flag
let s = createSession();
let t = nextTurn(s, 'A man claiming to be police said I won a prize but must transfer a fee urgently');
assert.ok(/code|transfer|link/i.test(t.reply));
t = nextTurn(s, 'Yes, he asked for the OTP code and to click a link');
assert.ok(/already|yes or no/i.test(t.reply));
t = nextTurn(s, 'No, I have not sent anything');
assert.ok(/HIGH risk/.test(t.reply) && t.sms === true, t.reply);
assert.ok(/Do not transfer/.test(t.reply));

// Acted=yes path gives freeze instructions (ID)
s = createSession();
nextTurn(s, 'Saya ditelepon petugas bank, akun saya akan diblokir kalau tidak memberi kode OTP sekarang juga');
nextTurn(s, 'Dia meminta kode verifikasi dan transfer');
t = nextTurn(s, 'Ya, sudah terlanjur saya kirim');
assert.ok(/TINGGI/.test(t.reply) && /blokir/.test(t.reply), t.reply);

// TwiML shape
const x = twiml('demo.example.com');
assert.ok(x.includes('<ConversationRelay') && x.includes('wss://demo.example.com/ws'));

console.log('ALL TESTS PASS');
