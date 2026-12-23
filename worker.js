export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/voice') {
      const twiml = '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay url="wss://' + url.host + '/ws" welcomeGreeting="Hello, this is Sentinel Call. Ceritakan panggilan mencurigakan yang Anda terima." /></Connect></Response>';
      return new Response(twiml, { headers: { 'Content-Type': 'text/xml' } });
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
      const pair = new WebSocketPair();
      const ws = pair[1];
      ws.accept();
      ws.addEventListener('message', (event) => {
        let msg = {};
        try { msg = JSON.parse(event.data); } catch (e) {}
        if (msg.type === 'prompt' && msg.last) {
          const text = (msg.voicePrompt || '').toLowerCase();
          const reply = /(otp|kode|password|pin|transfer|bank|hadiah|menang|polisi|paket|link)/.test(text)
            ? 'That sounds high risk. Jangan transfer uang, jangan klik link, dan jangan bagikan OTP atau PIN. Hang up and verify through official channels.'
            : 'Thank you. Did they ask for money, a code, or urgent action? Apakah mereka meminta uang, kode OTP, atau tindakan mendesak? If yes, treat it as a scam and hang up.';
          ws.send(JSON.stringify({ type: 'text', token: reply, last: true }));
        }
      });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response('Sentinel Call: voice AI hotline triaging scam calls in English and Bahasa Indonesia (Twilio ConversationRelay). Webhook: /voice');
  }
};
