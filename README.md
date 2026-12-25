# AI Receptionist Simulator 📞

An **offline, zero-dependency web app** that simulates an AI phone receptionist for clinics and small businesses — the kind that answers every call, books appointments, escalates emergencies, hands off to a human when needed, and rescues missed calls with an instant SMS/WhatsApp follow-up.

Built by **Faheem** ([@itxfeem](https://github.com/itxfeem)), a developer in Lahore, Pakistan, who builds AI chatbots and WhatsApp automation for clinics and small businesses. Missed calls are the single biggest leak for appointment-based businesses — a caller who gets no answer simply dials the next clinic on Google. This project models the fix.

> **Honest scope:** this is a *self-initiated showcase / simulator*, not a live telephony product and not built for a client. It places and receives no real calls, uses no voice or LLM APIs, and needs no keys or accounts. The "AI" is a transparent keyword intent engine (English + Roman Urdu) plus a booking state machine — deliberately simple, fully testable, and honest about what a real deployment would replace with speech-to-text, an LLM and a telephony provider. No data ever leaves your browser.

## ✨ Features

- **4 business presets** — dental clinic, salon & spa, plumber/home services, general clinic — each with its own services, PKR prices, hours, address, FAQs and bilingual greeting. Business name, phone, city, hours and address are editable, with live validation (invalid phone, missing services, empty hours/address warnings).
- **Call-flow engine** (`js/logic.js`, pure functions, no DOM):
  - **Intent detection** in English **and Roman Urdu** — booking, pricing, hours, location, FAQ, greeting, cancel/reschedule, complaint, human request, emergency (*"shadeed dard hai"*, *"charges kitne hain?"*, *"insaan se baat karwa dein"*).
  - **Safety-first priority:** emergency and human/complaint requests interrupt *any* stage, including mid-booking. Emergencies escalate with a 1122 reminder; unclear callers are clarified once, then handed to a human — never looped.
  - **Booking state machine:** service (by name, keyword or number) → caller name → day/time → yes/no confirmation, with re-asks for invalid names/times and pricing questions answered mid-flow without losing your place. The receptionist replies in the caller's language once they switch to Roman Urdu.
- **Live transcript simulator** — 9 scripted caller scenarios (English booking, Roman Urdu emergency, burst-pipe escalation, price→booking, reschedule, unclear caller…) you can **play automatically or step through**, plus a free-text "caller says" box and quick-phrase chips. Every caller turn is tagged with its detected intent.
- **Call summary + lead scoring** — outcome, main intent, caller/service/time captured, a 0–100 lead score (Hot/Warm/Cold) with a transparent points breakdown, and a concrete next action. Copy the summary in one click.
- **Missed-call rescue generator** — pick why the call was missed (missed / after-hours / busy) and generate ready-to-send **SMS** (with character/segment count), **WhatsApp in English**, and **WhatsApp in Roman Urdu**, plus a prefilled `wa.me` link for the caller (Pakistani `0300…` numbers auto-convert).
- **Analytics dashboard** — calls handled, bookings, escalations, human handoffs, booking/escalation rates, average lead score, intent breakdown bars and recent-call history. Load all 9 scenarios as demo history in one click.
- **Export** — download calls + analytics + business profile as JSON.
- **Persistence, theming, accessibility** — business profile, call history and theme persist in `localStorage`; light/dark mode (follows your OS first visit); skip link, labelled controls, `aria-live` transcript, visible focus rings, reduced-motion support, fully responsive.

## 🚀 Run it

No build step, no server required:

```bash
git clone https://github.com/itxfeem/ai-receptionist-simulator.git
cd ai-receptionist-simulator
# then simply open index.html in your browser
```

Or serve it (nicer for clipboard APIs on some browsers):

```bash
python3 -m http.server 8000
# visit http://localhost:8000
```

Run the tests (Node 18+):

```bash
npm test
# equivalent to: node --test tests/logic.test.js
```

## 🗂 Project structure

```
ai-receptionist-simulator/
├── index.html          # App shell: presets, simulator, rescue, analytics
├── css/
│   └── styles.css      # All styling (light/dark, responsive, accessible)
├── js/
│   ├── logic.js        # Pure engine: presets, EN/Roman-Urdu intents,
│   │                   # booking state machine, escalation, lead scoring,
│   │                   # rescue templates, analytics, validation, export.
│   │                   # No DOM — runs in browser AND Node.
│   └── app.js          # UI layer: rendering, playback, localStorage, export
├── tests/
│   └── logic.test.js   # node:test suite for logic.js (24 tests)
├── README.md
├── TESTING.md          # Actual test + smoke-check results
├── LICENSE             # MIT
├── package.json        # test/start scripts (no dependencies)
└── .gitignore
```

## 🧪 Try this

1. Pick **Plumber**, play *"Plumber: burst pipe emergency"* — watch it escalate instantly instead of trying to book.
2. Play *"Salon price → booking (Roman Urdu)"* — the caller asks prices in Roman Urdu, the receptionist answers in Roman Urdu and still completes the booking.
3. Start a free call and type `mere daant mein shadeed dard hai` — emergency detection works in Roman Urdu too.
4. Type nonsense twice — the receptionist clarifies once, then hands off to a human.
5. In **Missed-call rescue**, enter a name + `0300…` number and generate the follow-up messages + `wa.me` link.
6. Click **Load demo history** and check the analytics dashboard, then **Export JSON**.

## 🛠 Tech

Vanilla HTML/CSS/JavaScript. No frameworks, no build tools, no dependencies, no network calls. The logic module is UMD-style so the *exact same code* runs in the browser and under Node's built-in test runner.

## 🗺 Roadmap

- [ ] Editable services/FAQs per preset (currently preset-owned; profile fields are editable)
- [ ] Urdu script (اردو) replies alongside Roman Urdu
- [ ] Availability-aware booking (real calendar slots, double-booking prevention)
- [ ] Optional real deployment path: telephony (e.g. Twilio) + speech-to-text + LLM intent layer, keeping this simulator as the flow-design tool
- [ ] CSV export and per-business analytics filters

## 📄 License

MIT © 2026 Faheem — see [LICENSE](LICENSE).
