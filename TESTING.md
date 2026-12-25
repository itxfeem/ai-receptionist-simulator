# Testing

All results below are from actual runs on **2026-12-24** with **Node v24.22.1**.
No test framework was installed — the suite uses Node's built-in test runner
(`node:test` + `node:assert`), matching the project's zero-dependency rule.

## How to run

```bash
npm test
# equivalent to: node --test tests/logic.test.js
```

## Unit / logic tests — 24 passed, 0 failed

`js/logic.js` is DOM-free and shared verbatim between browser and Node, so
these tests exercise the exact engine the demo runs.

| # | Test | Result |
|---|------|--------|
| 1 | presets: all four business types exist with services + FAQs | ✔ pass |
| 2 | phone helpers: Pakistani local numbers normalise for wa.me | ✔ pass |
| 3 | formatPrice handles valid and invalid amounts | ✔ pass |
| 4 | intent detection: English booking / pricing / hours / location | ✔ pass |
| 5 | intent detection: Roman Urdu booking / pricing / hours | ✔ pass |
| 6 | intent priority: emergency and human beat booking | ✔ pass |
| 7 | service matching: keywords, names and numeric choice | ✔ pass |
| 8 | full English booking flow books and scores as a hot lead | ✔ pass |
| 9 | Roman Urdu price-then-book flow keeps language and service | ✔ pass |
| 10 | emergency scenarios escalate immediately (EN + Roman Urdu) | ✔ pass |
| 11 | human request and complaint hand off to the team | ✔ pass |
| 12 | unclear caller is clarified once, then handed off (never loops) | ✔ pass |
| 13 | reschedule request completes with a follow-up outcome | ✔ pass |
| 14 | clinic hours / FAQ / location answers come from the preset | ✔ pass |
| 15 | booking validation: bad name and bad time are re-asked, not accepted | ✔ pass |
| 16 | empty input and turns after call end are handled safely | ✔ pass |
| 17 | pricing question mid-booking is answered without losing the flow | ✔ pass |
| 18 | lead scoring: booked > interested > unknown, capped at 100 | ✔ pass |
| 19 | missed-call rescue templates: SMS, WhatsApp EN/UR, wa.me link | ✔ pass |
| 20 | analytics aggregates outcomes, rates and intents | ✔ pass |
| 21 | business validation catches missing name/phone/services | ✔ pass |
| 22 | export payload is JSON-safe and carries summary + analytics | ✔ pass |
| 23 | every shipped scenario runs end-to-end without throwing | ✔ pass |
| 24 | endCall closes an active call as completed, idempotently | ✔ pass |

Final run summary (verbatim):

```
ℹ tests 24
ℹ suites 0
ℹ pass 24
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

### Bugs found by the tests and fixed

1. **Price-then-book lost the service** — after asking *"bridal makeup ke
   charges kitne hain?"* and then saying *"appointment book karni hai"*, the
   engine asked "which service?" again. Fixed: a booking turn now reuses the
   already-identified service.
2. **Pricing question mid-booking selected the service instead of answering**
   — in the `booking_service` stage, *"root canal ke charges kitne hain?"*
   matched the service before the pricing intent was checked. Fixed: pricing
   is answered first, then the flow continues (test #17).

## Smoke checks (actual)

- **Syntax:** `node --check` passed for `js/logic.js`, `js/app.js` and
  `tests/logic.test.js`.
- **DOM wiring:** scripted cross-check confirmed every element id used by
  `app.js` (45 ids, including `data-copy` targets) exists in `index.html`
  (52 ids) — no missing ids; all referenced assets (`css/styles.css`,
  `js/logic.js`, `js/app.js`) exist on disk.
- **HTTP serve:** `python3 -m http.server` served `/`, `/css/styles.css`,
  `/js/logic.js` and `/js/app.js` with `200` and the expected page title.
- **Safety scan:** no API keys/secrets, no `fetch`/XHR — the app makes zero
  network calls and works fully offline / on GitHub Pages.

## Not covered

- No headless-browser screenshot test was run (no browser in the build
  environment); UI behaviour is covered indirectly via the logic suite, the
  DOM-id cross-check and the HTTP smoke test. Visual check recommended after
  enabling GitHub Pages.
- Real telephony/speech is out of scope by design (see README honest scope).
