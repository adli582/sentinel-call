# Sentinel Call

Real-time voice AI hotline built with **Twilio ConversationRelay** that helps
Indonesian small businesses triage suspicious calls, messages, and links — in
English or Bahasa Indonesia. Track 1 (The Voice AI Agent), Twilio Voice AI Hackathon.

The caller describes what they received. Sentinel asks three structured
questions, scores ten scam signals (OTP requests, urgency, malicious links,
APK installs, transfer demands, impersonation, prize hooks, secrecy,
remote-access, crypto promises), gives a spoken verdict with immediate
containment steps, and texts an SMS summary after the call.

## Architecture

```
Caller ──phone──▶ Twilio number ──POST /voice──▶ TwiML <Connect><ConversationRelay>
                                                        │ wss://…/ws
Twilio ASR/TTS ◀── text tokens (streamed, interruptible) ── Node server
                                                        │
                                          agent.js rule engine (+ optional LLM)
                                                        │
                                          SMS summary via Twilio Messages API
```

- `server.js` — HTTP + WebSocket. `POST /voice` returns ConversationRelay
  TwiML; `WS /ws` handles `setup` / `prompt` / `interrupt` (barge-in) / `dtmf`,
  streams sentence-by-sentence `text` tokens with `last:true`; `GET /` landing
  with judge outbound-call trigger (`POST /call`).
- `agent.js` — bilingual triage engine. Deterministic and offline by default
  (verdict never depends on an LLM). Set `OPENAI_API_KEY` to enrich follow-up
  replies via any OpenAI-compatible endpoint.

## Run

```bash
npm install
npm test          # unit + session tests
npm start         # PORT=8080
```

Expose it over HTTPS/WSS (any tunnel or host), set `PUBLIC_HOST`, then point
your Twilio number's Voice webhook at `https://<host>/voice`. Copy
`.env.example` to `.env` and fill Twilio credentials for SMS + outbound calls.

## Try it

> "Someone claiming to be my bank said my account will be blocked unless I
> share the OTP code and click a link right now."
> → **HIGH risk, 100/100** with containment steps + SMS summary.

Bahasa Indonesia works too: *"Saya ditelepon petugas bank, akun saya akan
diblokir kalau tidak memberi kode OTP sekarang juga."*

## License

MIT

Hosted webhook: https://sentinel-call.masta2524.workers.dev/voice (Cloudflare Worker, worker.js)
Demo video: https://youtu.be/rotfUzsCPPU


