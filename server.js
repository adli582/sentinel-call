// Sentinel Call — Twilio ConversationRelay voice agent.
// POST /voice  -> TwiML <Connect><ConversationRelay>
// WS   /ws     -> setup/prompt/interrupt/dtmf in, text tokens out
// GET  /       -> landing + outbound-call trigger for judges
// POST /call   -> outbound call to a judge-provided number (needs Twilio env)
// SMS summary after verdict (needs Twilio env; skipped silently without it)
'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');
const { createSession, nextTurn, llmReply } = require('./agent');

const PORT = process.env.PORT || 8080;
const HOST = process.env.PUBLIC_HOST || ''; // e.g. sentinel.example.com (no scheme)
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function twiml(host) {
  const wsUrl = `wss://${host}/ws`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="${esc(wsUrl)}" welcomeGreeting="Hello, this is Sentinel Call, the scam triage hotline. Tell me what happened: who contacted you, and what did they ask you to do? Anda juga bisa bicara Bahasa Indonesia." language="en-US" interruptible="any" dtmfDetection="true" hints="OTP,transfer,link,APK,bank,hadiah,undian,blokir" />
  </Connect>
</Response>`;
}

async function sendSms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !tok || !from || !to) return false;
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 480) }),
    });
    return r.ok;
  } catch { return false; }
}

async function outboundCall(to, host) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !tok || !from) throw new Error('Twilio env not configured');
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Url: `https://${host}/voice` }),
  });
  if (!r.ok) throw new Error('Twilio call failed: ' + r.status);
  return r.json();
}

const LANDING = `<!doctype html><meta charset="utf-8"><title>Sentinel Call</title>
<body style="font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px">
<h1>Sentinel Call</h1>
<p>Real-time voice AI hotline (Twilio ConversationRelay) that triages suspicious
calls, messages and links for Indonesian small businesses — in English or Bahasa Indonesia.</p>
<p>Call the demo number, or enter your number and Sentinel will call you:</p>
<form method="POST" action="/call"><input name="to" placeholder="+62..." required>
<button>Call me</button></form>
<p>Try: “Someone claiming to be my bank said my account will be blocked unless I
share the OTP code and click a link right now.”</p></body>`;

const server = http.createServer(async (req, res) => {
  const host = HOST || req.headers.host;
  if (req.url === '/voice') {
    res.writeHead(200, { 'content-type': 'text/xml' }); return res.end(twiml(host));
  }
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}');
  }
  if (req.url === '/call' && req.method === 'POST') {
    let body = ''; req.on('data', c => body += c); req.on('end', async () => {
      const to = new URLSearchParams(body).get('to') || '';
      if (!/^\+[1-9]\d{7,14}$/.test(to)) { res.writeHead(400); return res.end('Use E.164 format, e.g. +62812...'); }
      try { await outboundCall(to, host); res.writeHead(200); res.end('Calling you now from Sentinel Call.'); }
      catch (e) { res.writeHead(502); res.end(String(e.message)); }
    }); return;
  }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end(LANDING);
});

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', ws => {
  const session = createSession();
  let caller = null, speaking = false;
  const speak = text => {
    // Stream sentence-by-sentence so TTS starts fast; last:true ends the turn.
    const parts = text.match(/[^.!?]+[.!?]+/g) || [text];
    speaking = true;
    parts.forEach((p, i) => ws.send(JSON.stringify({ type: 'text', token: p.trim() + ' ', last: i === parts.length - 1, interruptible: true })));
  };
  ws.on('message', async raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.type === 'setup') { caller = msg.from || null; return; }
    if (msg.type === 'interrupt') { speaking = false; return; } // barge-in: stop, listen
    if (msg.type === 'dtmf') { speak(session.lang === 'id' ? 'Baik, lanjutkan cerita Anda.' : 'Okay, please continue.'); return; }
    if (msg.type !== 'prompt' || !msg.voicePrompt) return;
    const turn = nextTurn(session, msg.voicePrompt);
    let reply = turn.reply;
    if (session.done && !turn.end) reply = (await llmReply(session, msg.voicePrompt)) || reply;
    speak(reply);
    if (turn.sms && caller) sendSms(caller, 'Sentinel Call: ' + reply);
    if (turn.end) ws.send(JSON.stringify({ type: 'end' }));
  });
});

if (require.main === module) server.listen(PORT, () => console.log(`Sentinel Call on :${PORT}`));
module.exports = { server, twiml };
