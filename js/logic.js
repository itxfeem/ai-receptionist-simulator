/**
 * AI Receptionist Simulator — pure logic.
 *
 * No DOM, no network, no API keys. This file runs unchanged in the browser
 * (as window.ReceptionistLogic) and in Node (module.exports) so the exact
 * code the demo uses is the code the test suite exercises.
 *
 * Honest scope: this is a *simulator* of a phone receptionist's call flow —
 * keyword intent detection (English + Roman Urdu), a booking state machine,
 * emergency / human escalation, lead scoring, missed-call rescue templates
 * and call analytics. It does not place or receive real phone calls.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReceptionistLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function norm(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/[^a-z0-9\s']/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function formatPrice(amount, currency) {
    var n = Number(amount);
    if (!isFinite(n) || n < 0) return '—';
    return (currency || 'Rs') + ' ' + Math.round(n).toLocaleString('en-PK');
  }

  /** Pakistani local 0300… -> 92300… ; already-international kept as digits. */
  function normalizePhone(raw) {
    var digits = String(raw == null ? '' : raw).replace(/[^\d]/g, '');
    if (!digits) return '';
    if (digits.indexOf('0092') === 0) digits = digits.slice(2);
    if (digits.charAt(0) === '0') digits = '92' + digits.slice(1);
    return digits;
  }

  function isValidPhone(raw) {
    var d = normalizePhone(raw);
    return /^92\d{10}$/.test(d) || /^\d{10,15}$/.test(d);
  }

  function waLink(phone, message) {
    var d = normalizePhone(phone);
    if (!d) return '';
    return 'https://wa.me/' + d + (message ? '?text=' + encodeURIComponent(message) : '');
  }

  /* ------------------------------------------------------------------ */
  /* Business presets                                                    */
  /* ------------------------------------------------------------------ */

  var PRESETS = {
    dental: {
      id: 'dental', label: 'Dental Clinic', icon: '🦷',
      businessName: 'Bright Smile Dental', city: 'Lahore',
      phone: '0300 1234567', hours: 'Mon–Sat, 10 AM – 9 PM (Sun closed)',
      address: 'Main Boulevard, Gulberg, Lahore',
      greetingEn: 'Thank you for calling Bright Smile Dental. I can book an appointment, share prices, or connect you to our team. How can I help?',
      greetingUr: 'Bright Smile Dental mein khush amdeed. Main appointment book kar sakti hoon, prices bata sakti hoon, ya team se mila sakti hoon. Main aap ki kya madad karoon?',
      services: [
        { name: 'Dental Checkup', price: 1500, duration: '30 min', keywords: ['checkup', 'check up', 'examination', 'muaina'] },
        { name: 'Teeth Cleaning', price: 4000, duration: '45 min', keywords: ['cleaning', 'scaling', 'safai', 'polish'] },
        { name: 'Root Canal', price: 18000, duration: '60 min', keywords: ['root canal', 'rct'] },
        { name: 'Braces Consultation', price: 2000, duration: '30 min', keywords: ['braces', 'aligner', 'taar'] },
        { name: 'Tooth Extraction', price: 5000, duration: '40 min', keywords: ['extraction', 'tooth removal', 'daant nikalna', 'nikalwana'] }
      ],
      faqs: [
        { keywords: ['parking', 'park'], en: 'Yes, free parking is available right outside the clinic.', ur: 'Ji haan, clinic ke bahar muft parking mojood hai.' },
        { keywords: ['insurance', 'panel', 'sehat card'], en: 'We accept most major insurance panels — please bring your card and CNIC.', ur: 'Hum aksar insurance panels qabool karte hain — card aur CNIC zaroor layen.' },
        { keywords: ['doctor', 'dentist name', 'who is'], en: 'Our lead dentist has 10+ years of experience in cosmetic and general dentistry.', ur: 'Hamare lead dentist ko cosmetic aur general dentistry mein 10 saal se zyada tajurba hai.' }
      ]
    },
    salon: {
      id: 'salon', label: 'Salon & Spa', icon: '💇',
      businessName: 'Glow Studio Salon', city: 'Lahore',
      phone: '0321 7654321', hours: 'Daily, 11 AM – 10 PM',
      address: 'MM Alam Road, Lahore',
      greetingEn: 'Welcome to Glow Studio Salon. I can book your appointment or share our services and prices. How can I help?',
      greetingUr: 'Glow Studio Salon mein khush amdeed. Main appointment book kar sakti hoon ya services aur prices bata sakti hoon. Kya madad karoon?',
      services: [
        { name: 'Haircut & Styling', price: 2500, duration: '45 min', keywords: ['haircut', 'hair cut', 'baal katwana', 'styling'] },
        { name: 'Hair Colour', price: 9000, duration: '120 min', keywords: ['colour', 'color', 'dye', 'rang'] },
        { name: 'Bridal Makeup', price: 35000, duration: '180 min', keywords: ['bridal', 'dulhan', 'makeup'] },
        { name: 'Facial', price: 4500, duration: '60 min', keywords: ['facial', 'glow'] },
        { name: 'Manicure & Pedicure', price: 3000, duration: '60 min', keywords: ['manicure', 'pedicure', 'nails', 'nakhun'] }
      ],
      faqs: [
        { keywords: ['ladies only', 'women only', 'sirf khawateen'], en: 'Yes, we are a ladies-only salon with an all-female team.', ur: 'Ji haan, hum sirf khawateen ke liye hain aur saari team khawateen par mushtamil hai.' },
        { keywords: ['home service', 'ghar par'], en: 'Home service is available for bridal bookings within Lahore.', ur: 'Bridal booking ke liye Lahore mein ghar par service mojood hai.' },
        { keywords: ['parking', 'park'], en: 'Valet parking is available at the entrance.', ur: 'Entrance par valet parking mojood hai.' }
      ]
    },
    plumber: {
      id: 'plumber', label: 'Plumber / Home Services', icon: '🔧',
      businessName: 'FixIt Plumbing Lahore', city: 'Lahore',
      phone: '0333 9876543', hours: '24/7 emergency service',
      address: 'Serving all of Lahore — we come to you',
      greetingEn: 'Thanks for calling FixIt Plumbing. Is this an emergency, or would you like to book a visit?',
      greetingUr: 'FixIt Plumbing mein khush amdeed. Kya yeh emergency hai, ya aap visit book karna chahte hain?',
      services: [
        { name: 'Leak Repair', price: 3500, duration: '60 min', keywords: ['leak', 'leakage', 'tapak', 'nalka'] },
        { name: 'Drain Unblocking', price: 4000, duration: '60 min', keywords: ['drain', 'blocked', 'band nal', 'gutter'] },
        { name: 'Water Motor Repair', price: 6000, duration: '90 min', keywords: ['motor', 'pump', 'paani ki motor'] },
        { name: 'Bathroom Fitting', price: 12000, duration: 'half day', keywords: ['bathroom', 'fitting', 'commode', 'shower'] },
        { name: 'Geyser Service', price: 4500, duration: '60 min', keywords: ['geyser', 'water heater'] }
      ],
      faqs: [
        { keywords: ['visit charges', 'inspection', 'aane ke charges'], en: 'The visit/inspection fee is Rs 1,000, adjusted in your final bill if you proceed.', ur: 'Visit fee Rs 1,000 hai, jo kaam karwane par final bill mein adjust ho jati hai.' },
        { keywords: ['warranty', 'guarantee', 'garanti'], en: 'All repair work carries a 30-day workmanship warranty.', ur: 'Tamam repair kaam par 30 din ki workmanship warranty hai.' },
        { keywords: ['areas', 'which areas', 'kin ilaqon'], en: 'We cover all of Lahore, with same-day visits in most areas.', ur: 'Hum puray Lahore mein service dete hain, aksar ilaqon mein usi din visit ho jata hai.' }
      ]
    },
    clinic: {
      id: 'clinic', label: 'General Clinic', icon: '🏥',
      businessName: 'CityCare Clinic', city: 'Lahore',
      phone: '0301 5556677', hours: 'Mon–Sat, 9 AM – 10 PM (Sun 10 AM – 2 PM)',
      address: 'Jail Road, Lahore',
      greetingEn: 'Thank you for calling CityCare Clinic. I can book a doctor appointment, share timings, or connect you to reception. How can I help?',
      greetingUr: 'CityCare Clinic mein khush amdeed. Main doctor ki appointment book kar sakti hoon, timings bata sakti hoon, ya reception se mila sakti hoon. Kya madad karoon?',
      services: [
        { name: 'GP Consultation', price: 2000, duration: '20 min', keywords: ['gp', 'general physician', 'doctor', 'bukhar', 'fever'] },
        { name: 'Child Specialist', price: 3000, duration: '20 min', keywords: ['child', 'bacha', 'bachay', 'pediatric'] },
        { name: 'Dermatology (Skin)', price: 3500, duration: '20 min', keywords: ['skin', 'dermatology', 'jild', 'acne'] },
        { name: 'Blood Test (CBC)', price: 1200, duration: '15 min', keywords: ['blood test', 'cbc', 'khoon ka test', 'lab'] },
        { name: 'ECG', price: 2500, duration: '15 min', keywords: ['ecg', 'dil ka test'] }
      ],
      faqs: [
        { keywords: ['reports', 'report kab'], en: 'Lab reports are usually ready the same evening and sent on WhatsApp.', ur: 'Lab reports aam tor par usi shaam tayyar ho jati hain aur WhatsApp par bhej di jati hain.' },
        { keywords: ['insurance', 'sehat card', 'panel'], en: 'We accept Sehat Card and most insurance panels.', ur: 'Hum Sehat Card aur aksar insurance panels qabool karte hain.' },
        { keywords: ['parking', 'park'], en: 'Basement parking is free for patients.', ur: 'Mareezon ke liye basement parking muft hai.' }
      ]
    }
  };

  function getPreset(id) {
    var p = PRESETS[id] || PRESETS.dental;
    return clone(p);
  }
  function listPresets() {
    return Object.keys(PRESETS).map(function (k) {
      var p = PRESETS[k];
      return { id: p.id, label: p.label, icon: p.icon, businessName: p.businessName };
    });
  }

  /* ------------------------------------------------------------------ */
  /* Intent detection (English + Roman Urdu keyword engine)              */
  /* ------------------------------------------------------------------ */

  var INTENT_KEYWORDS = [
    // Order = priority. Emergency and human requests always win, so a caller
    // in trouble is never trapped in a booking flow.
    ['emergency', ['emergency', 'urgent', 'bleeding', 'severe pain', 'unbearable pain', 'accident',
      'burst pipe', 'flooding', 'flood', 'gas leak', 'unconscious', 'chest pain', 'cant breathe',
      "can't breathe", 'khoon beh', 'khoon nikal', 'shadeed dard', 'bohat dard', 'behosh',
      'fori madad', 'paani bhar gaya', 'pipe phat', 'aag lag']],
    ['human', ['human', 'real person', 'talk to someone', 'manager', 'owner', 'agent',
      'receptionist se', 'insaan se baat', 'banday se baat', 'bande se baat', 'malik se',
      'kisi se baat karwa', 'operator']],
    ['complaint', ['complaint', 'shikayat', 'bad service', 'very disappointed', 'refund',
      'paisay wapis', 'paise wapis', 'naraz']],
    ['cancel', ['cancel', 'reschedule', 'change my appointment', 'appointment change',
      'mansookh', 'time badalna', 'date badalni', 'aage kar dein']],
    ['booking', ['book', 'appointment', 'schedule', 'reserve', 'slot', 'visit book',
      'appointment chahiye', 'time lena', 'booking karni', 'milna hai', 'number lagana',
      'checkup karwana', 'karwana hai', 'chahiye kal', 'chahiye aaj']],
    ['pricing', ['price', 'prices', 'cost', 'charges', 'charge', 'fee', 'fees', 'rate', 'rates',
      'kitna', 'kitne', 'qeemat', 'charges kya', 'paisay kitne', 'paise kitne', 'how much']],
    ['hours', ['open', 'timing', 'timings', 'hours', 'when do you close', 'kab khulta',
      'kab band', 'khulne ka time', 'band hone']],
    ['location', ['where', 'address', 'location', 'directions', 'kahan', 'pata', 'address kya']],
    ['greeting', ['hello', 'hi', 'hey', 'salam', 'salaam', 'aoa', 'assalam', 'good morning',
      'good evening', 'good afternoon']]
  ];

  var ROMAN_URDU_MARKERS = ['hai', 'hain', 'kya', 'kitna', 'kitne', 'chahiye', 'kab', 'kahan',
    'mujhe', 'mera', 'meri', 'karni', 'karna', 'karwana', 'nahi', 'aap', 'kal', 'aaj', 'bhai',
    'shukriya', 'meherbani', 'wala', 'wali', 'kar dein', 'bata dein', 'dard'];

  function detectLanguage(text) {
    var t = ' ' + norm(text) + ' ';
    var hits = 0;
    ROMAN_URDU_MARKERS.forEach(function (w) { if (t.indexOf(' ' + w + ' ') !== -1) hits++; });
    return hits >= 1 ? 'ur' : 'en';
  }

  function matchService(text, preset) {
    var t = norm(text);
    if (!t || !preset || !preset.services) return null;
    // Numeric choice ("2") against the numbered service list.
    if (/^[1-9]$/.test(t)) {
      var idx = Number(t) - 1;
      return preset.services[idx] || null;
    }
    var best = null, bestLen = 0;
    preset.services.forEach(function (s) {
      var names = [norm(s.name)].concat((s.keywords || []).map(norm));
      names.forEach(function (k) {
        if (k && t.indexOf(k) !== -1 && k.length > bestLen) { best = s; bestLen = k.length; }
      });
    });
    return best;
  }

  function matchFaq(text, preset) {
    var t = norm(text);
    if (!t || !preset || !preset.faqs) return null;
    for (var i = 0; i < preset.faqs.length; i++) {
      var f = preset.faqs[i];
      for (var j = 0; j < f.keywords.length; j++) {
        if (t.indexOf(norm(f.keywords[j])) !== -1) return f;
      }
    }
    return null;
  }

  /**
   * detectIntent(text, preset) -> { intent, language, matched, service }
   * Priority: emergency > human > complaint > cancel > booking > pricing >
   * hours > location > greeting > faq > unknown.
   */
  function detectIntent(text, preset) {
    var t = norm(text);
    var language = detectLanguage(text);
    var service = matchService(text, preset);
    if (!t) return { intent: 'unknown', language: language, matched: '', service: null };
    for (var i = 0; i < INTENT_KEYWORDS.length; i++) {
      var intent = INTENT_KEYWORDS[i][0], words = INTENT_KEYWORDS[i][1];
      for (var j = 0; j < words.length; j++) {
        if (t.indexOf(norm(words[j])) !== -1) {
          return { intent: intent, language: language, matched: words[j], service: service };
        }
      }
    }
    var faq = matchFaq(text, preset);
    if (faq) return { intent: 'faq', language: language, matched: faq.keywords[0], service: service, faq: faq };
    if (service) return { intent: 'booking', language: language, matched: service.name, service: service };
    return { intent: 'unknown', language: language, matched: '', service: null };
  }

  /* ------------------------------------------------------------------ */
  /* Call flow engine                                                    */
  /* ------------------------------------------------------------------ */

  var callCounter = 0;

  function serviceListText(preset, language) {
    return preset.services.map(function (s, i) {
      return (i + 1) + ') ' + s.name + ' — ' + formatPrice(s.price) + ' (' + s.duration + ')';
    }).join('\n');
  }

  function priceText(preset, service, language) {
    if (service) {
      return language === 'ur'
        ? service.name + ' ke charges ' + formatPrice(service.price) + ' hain (' + service.duration + '). Kya main aap ke liye appointment book kar doon?'
        : service.name + ' is ' + formatPrice(service.price) + ' (' + service.duration + '). Would you like me to book it for you?';
    }
    return (language === 'ur' ? 'Hamari services aur prices yeh hain:\n' : 'Here are our services and prices:\n') +
      serviceListText(preset, language) +
      (language === 'ur' ? '\nKis service ki appointment chahiye?' : '\nWhich one would you like to book?');
  }

  function startCall(preset, options) {
    options = options || {};
    callCounter++;
    var language = options.language === 'ur' ? 'ur' : 'en';
    var greeting = language === 'ur' ? preset.greetingUr : preset.greetingEn;
    return {
      id: options.id || ('call-' + Date.now() + '-' + callCounter),
      presetId: preset.id,
      businessName: preset.businessName,
      status: 'active',           // active | booked | escalated | handoff | completed
      stage: 'intent',            // intent | booking_service | booking_name | booking_time | booking_confirm | done
      language: language,
      callerName: options.callerName || '',
      service: null,
      preferredTime: '',
      intentHistory: [],
      unknownCount: 0,
      askedPricing: false,
      transcript: [{ speaker: 'ai', text: greeting }],
      startedAt: options.now || null,
      endedAt: null,
      outcome: null
    };
  }

  function aiSay(call, text) { call.transcript.push({ speaker: 'ai', text: text }); return text; }

  function finish(call, status, outcome) {
    call.status = status;
    call.stage = 'done';
    call.outcome = outcome;
    return call;
  }

  var TIME_HINTS = ['today', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
    'saturday', 'sunday', 'morning', 'afternoon', 'evening', 'night', 'aaj', 'kal', 'parso',
    'subah', 'dopahar', 'shaam', 'raat', 'baje', 'am', 'pm'];
  function looksLikeTime(text) {
    var t = norm(text);
    if (/\d{1,2}(:\d{2})?\s*(am|pm|baje)?/.test(t) && /\d/.test(t)) return true;
    return TIME_HINTS.some(function (w) { return (' ' + t + ' ').indexOf(' ' + w + ' ') !== -1; });
  }

  function looksLikeName(text) {
    var t = String(text || '').trim();
    if (t.length < 2 || t.length > 60) return false;
    if (!/[a-zA-Z]/.test(t)) return false;
    if (/^\d+$/.test(t.replace(/\s/g, ''))) return false;
    return true;
  }

  function cleanName(text) {
    return String(text || '')
      .replace(/^(my name is|i am|i'm|mera naam|naam hai|this is)\s+/i, '')
      .replace(/[.!]+$/, '')
      .trim()
      .split(/\s+/).slice(0, 4).join(' ');
  }

  var YES_WORDS = ['yes', 'yeah', 'yep', 'confirm', 'confirmed', 'ok', 'okay', 'sure', 'haan',
    'han', 'ji', 'jee', 'theek hai', 'bilkul', 'kar dein', 'done'];
  var NO_WORDS = ['no', 'nope', 'nahi', 'nahin', 'na', 'change', 'badalna'];

  function isYes(text) {
    var t = ' ' + norm(text) + ' ';
    return YES_WORDS.some(function (w) { return t.indexOf(' ' + w + ' ') !== -1 || t.indexOf(' ' + w + ',') !== -1; });
  }
  function isNo(text) {
    var t = ' ' + norm(text) + ' ';
    return NO_WORDS.some(function (w) { return t.indexOf(' ' + w + ' ') !== -1; });
  }

  /**
   * processCallerTurn(call, preset, text) -> { call, reply, intent, action }
   * Mutates and returns the call (callers keep one call object per session).
   * Actions: answer | ask_service | ask_name | ask_time | ask_confirm |
   *          booked | escalated | handoff | completed | clarify | error
   */
  function processCallerTurn(call, preset, text) {
    if (!call || call.status !== 'active') {
      return { call: call, reply: '', intent: 'unknown', action: 'error',
        error: 'This call has already ended. Start a new call.' };
    }
    var raw = String(text == null ? '' : text).trim();
    if (!raw) {
      var emptyReply = call.language === 'ur'
        ? 'Maaf kijiye, main sun nahi saki. Kya aap dobara bata sakte hain?'
        : "Sorry, I didn't catch that. Could you say it again?";
      return { call: call, reply: aiSay(call, emptyReply), intent: 'unknown', action: 'clarify' };
    }

    var detected = detectIntent(raw, preset);
    var intent = detected.intent;
    // Stick with the caller's language once they use Roman Urdu.
    if (detected.language === 'ur') call.language = 'ur';
    var lang = call.language;
    call.transcript.push({ speaker: 'caller', text: raw, intent: intent });
    call.intentHistory.push(intent);
    if (intent === 'pricing') call.askedPricing = true;
    if (detected.service && !call.service) call.service = detected.service.name;

    /* --- Safety-first branches, valid at any stage --- */
    if (intent === 'emergency') {
      var eReply = lang === 'ur'
        ? 'Yeh emergency lagti hai — main foran hamari team ko alert kar rahi hoon aur aap ko priority line par transfer kar rahi hoon. Agar kisi ki jaan ko khatra hai to barah-e-karam 1122 par bhi call karein. Line par rahein.'
        : "This sounds urgent — I'm alerting our team right now and transferring you to the priority line. If anyone is in danger, please also call 1122. Please stay on the line.";
      finish(call, 'escalated', 'emergency_escalation');
      return { call: call, reply: aiSay(call, eReply), intent: intent, action: 'escalated' };
    }
    if (intent === 'human' || intent === 'complaint') {
      var hReply = intent === 'complaint'
        ? (lang === 'ur'
          ? 'Aap ko takleef hui, is ke liye maazrat. Main aap ko foran hamare manager se mila rahi hoon taake masla hal ho sakay.'
          : "I'm sorry about that experience. I'm connecting you to our manager right away so this can be resolved.")
        : (lang === 'ur'
          ? 'Bilkul, main aap ko hamari team ke member se mila rahi hoon. Barah-e-karam line par rahein.'
          : 'Of course — connecting you to a member of our team now. Please hold for a moment.');
      finish(call, 'handoff', intent === 'complaint' ? 'complaint_handoff' : 'human_handoff');
      return { call: call, reply: aiSay(call, hReply), intent: intent, action: 'handoff' };
    }
    if (intent === 'cancel') {
      var cReply = lang === 'ur'
        ? 'Samajh gayi — appointment change/cancel karne ke liye main aap ki request team ko bhej rahi hoon, woh jald WhatsApp par confirm kar dein ge. Shukriya!'
        : "Understood — I've sent your reschedule/cancel request to the team and they'll confirm on WhatsApp shortly. Thank you for calling!";
      finish(call, 'completed', 'reschedule_request');
      return { call: call, reply: aiSay(call, cReply), intent: intent, action: 'completed' };
    }

    /* --- Booking state machine --- */
    if (call.stage === 'booking_service') {
      if (intent === 'pricing') {
        if (detected.service) call.service = detected.service.name;
        return { call: call, reply: aiSay(call, priceText(preset, detected.service, lang)), intent: intent, action: 'answer' };
      }
      var svc = matchService(raw, preset);
      if (svc) {
        call.service = svc.name;
        call.stage = call.callerName ? 'booking_time' : 'booking_name';
        var r1 = call.callerName
          ? (lang === 'ur' ? svc.name + ' theek hai. Kis din aur time par aana chahenge? (masalan: kal 5 baje)' : svc.name + ' it is. What day and time suits you? (e.g. tomorrow 5 PM)')
          : (lang === 'ur' ? svc.name + ' theek hai. Aap ka naam kya hai?' : svc.name + ' it is. May I have your name, please?');
        return { call: call, reply: aiSay(call, r1), intent: intent, action: call.callerName ? 'ask_time' : 'ask_name' };
      }
      var rSvc = lang === 'ur'
        ? 'Maaf kijiye, woh service samajh nahi aayi. Barah-e-karam number ya naam bata dein:\n' + serviceListText(preset, lang)
        : "Sorry, I didn't recognise that service. Please reply with a number or name:\n" + serviceListText(preset, lang);
      return { call: call, reply: aiSay(call, rSvc), intent: intent, action: 'ask_service' };
    }

    if (call.stage === 'booking_name') {
      if (!looksLikeName(raw)) {
        var rName = lang === 'ur'
          ? 'Barah-e-karam apna naam bata dein taake appointment aap ke naam par book ho sakay.'
          : 'Could you please tell me your name so I can book the appointment under it?';
        return { call: call, reply: aiSay(call, rName), intent: intent, action: 'ask_name' };
      }
      call.callerName = cleanName(raw);
      call.stage = 'booking_time';
      var r2 = lang === 'ur'
        ? 'Shukriya, ' + call.callerName + '. Kis din aur time par aana chahenge? (masalan: kal shaam 5 baje)'
        : 'Thank you, ' + call.callerName + '. What day and time suits you? (e.g. tomorrow at 5 PM)';
      return { call: call, reply: aiSay(call, r2), intent: intent, action: 'ask_time' };
    }

    if (call.stage === 'booking_time') {
      if (!looksLikeTime(raw)) {
        var rTime = lang === 'ur'
          ? 'Barah-e-karam din aur time bata dein — masalan "kal 5 baje" ya "Saturday morning".'
          : 'Please tell me a day and time — for example "tomorrow 5 PM" or "Saturday morning".';
        return { call: call, reply: aiSay(call, rTime), intent: intent, action: 'ask_time' };
      }
      call.preferredTime = raw.replace(/[.!]+$/, '');
      call.stage = 'booking_confirm';
      var svcObj = preset.services.filter(function (s) { return s.name === call.service; })[0];
      var priceBit = svcObj ? ' (' + formatPrice(svcObj.price) + ')' : '';
      var r3 = lang === 'ur'
        ? 'Confirm kar dein: ' + call.service + priceBit + ', ' + call.preferredTime + ', naam: ' + call.callerName + '. Kya main book kar doon? (haan/nahi)'
        : 'Please confirm: ' + call.service + priceBit + ' on ' + call.preferredTime + ' for ' + call.callerName + '. Shall I book it? (yes/no)';
      return { call: call, reply: aiSay(call, r3), intent: intent, action: 'ask_confirm' };
    }

    if (call.stage === 'booking_confirm') {
      if (isYes(raw)) {
        var r4 = lang === 'ur'
          ? 'Ho gaya! Aap ki ' + call.service + ' appointment ' + call.preferredTime + ' ke liye book ho gayi hai. Confirmation WhatsApp par bhej di jayegi. Shukriya!'
          : 'Done! Your ' + call.service + ' appointment is booked for ' + call.preferredTime + '. A confirmation will be sent on WhatsApp. Thank you for calling!';
        finish(call, 'booked', 'appointment_booked');
        return { call: call, reply: aiSay(call, r4), intent: intent, action: 'booked' };
      }
      if (isNo(raw)) {
        call.stage = 'booking_time';
        var r5 = lang === 'ur'
          ? 'Koi baat nahi. Phir kis din aur time par book karoon?'
          : 'No problem. What day and time would you prefer instead?';
        return { call: call, reply: aiSay(call, r5), intent: intent, action: 'ask_time' };
      }
      var r6 = lang === 'ur'
        ? 'Barah-e-karam "haan" ya "nahi" mein jawab dein — kya main yeh appointment book kar doon?'
        : 'Please answer yes or no — shall I book this appointment?';
      return { call: call, reply: aiSay(call, r6), intent: intent, action: 'ask_confirm' };
    }

    /* --- Free-form intent handling (stage: intent) --- */
    switch (intent) {
      case 'booking': {
        var existingSvc = preset.services.filter(function (x) { return x.name === call.service; })[0] || null;
        if (detected.service || existingSvc) {
          call.service = (detected.service || existingSvc).name;
          call.stage = call.callerName ? 'booking_time' : 'booking_name';
          var rb = call.callerName
            ? (lang === 'ur' ? 'Zaroor, ' + call.service + ' book kar deti hoon. Kis din aur time par?' : 'Of course, I can book ' + call.service + ' for you. What day and time suits you?')
            : (lang === 'ur' ? 'Zaroor, ' + call.service + ' book kar deti hoon. Aap ka naam kya hai?' : 'Of course, I can book ' + call.service + ' for you. May I have your name?');
          return { call: call, reply: aiSay(call, rb), intent: intent, action: call.callerName ? 'ask_time' : 'ask_name' };
        }
        call.stage = 'booking_service';
        var rb2 = (lang === 'ur' ? 'Zaroor! Kis service ki appointment chahiye?\n' : 'Of course! Which service would you like to book?\n') +
          serviceListText(preset, lang);
        return { call: call, reply: aiSay(call, rb2), intent: intent, action: 'ask_service' };
      }
      case 'pricing':
        if (detected.service) call.service = detected.service.name;
        return { call: call, reply: aiSay(call, priceText(preset, detected.service, lang)), intent: intent, action: 'answer' };
      case 'hours': {
        var rh = lang === 'ur'
          ? 'Hamare timings hain: ' + preset.hours + '. Kya main appointment book kar doon?'
          : 'Our hours are: ' + preset.hours + '. Would you like me to book an appointment?';
        return { call: call, reply: aiSay(call, rh), intent: intent, action: 'answer' };
      }
      case 'location': {
        var rl = lang === 'ur'
          ? 'Hum yahan hain: ' + preset.address + '. Kya main aap ke liye appointment book kar doon?'
          : 'You can find us at: ' + preset.address + '. Shall I book an appointment for you?';
        return { call: call, reply: aiSay(call, rl), intent: intent, action: 'answer' };
      }
      case 'faq': {
        var faq = detected.faq || matchFaq(raw, preset);
        var rf = faq ? (lang === 'ur' ? faq.ur : faq.en) : '';
        return { call: call, reply: aiSay(call, rf), intent: intent, action: 'answer' };
      }
      case 'greeting': {
        var rg = lang === 'ur'
          ? 'Walaikum assalam! Main appointment book kar sakti hoon, prices/timings bata sakti hoon, ya team se mila sakti hoon. Kya madad karoon?'
          : 'Hello! I can book an appointment, share prices and timings, or connect you to our team. How can I help?';
        return { call: call, reply: aiSay(call, rg), intent: intent, action: 'answer' };
      }
      default: {
        call.unknownCount++;
        if (call.unknownCount >= 2) {
          var ru2 = lang === 'ur'
            ? 'Maaf kijiye, main theek se samajh nahi pa rahi. Main aap ko hamari team se mila rahi hoon taake woh madad kar saken.'
            : "I'm sorry, I'm not understanding properly. Let me connect you to our team so they can help.";
          finish(call, 'handoff', 'unresolved_handoff');
          return { call: call, reply: aiSay(call, ru2), intent: intent, action: 'handoff' };
        }
        var ru = lang === 'ur'
          ? 'Maaf kijiye, samajh nahi aaya. Aap appointment book karna chahte hain, prices jaanna chahte hain, ya team se baat karna chahte hain?'
          : "Sorry, I didn't quite get that. Would you like to book an appointment, hear prices, or speak to our team?";
        return { call: call, reply: aiSay(call, ru), intent: intent, action: 'clarify' };
      }
    }
  }

  function endCall(call, now) {
    if (call && call.status === 'active') {
      finish(call, 'completed', call.outcome || 'caller_hung_up');
    }
    if (call) call.endedAt = now || call.endedAt || null;
    return call;
  }

  /* ------------------------------------------------------------------ */
  /* Lead scoring + summary                                              */
  /* ------------------------------------------------------------------ */

  function scoreLead(call) {
    var reasons = [];
    var score = 0;
    function add(points, reason) { score += points; reasons.push({ points: points, reason: reason }); }
    if (!call) return { score: 0, grade: 'Cold', reasons: [] };
    if (call.status === 'booked') add(40, 'Appointment booked');
    if (call.service) add(15, 'Service identified: ' + call.service);
    if (call.callerName) add(15, 'Caller name captured');
    if (call.preferredTime) add(15, 'Preferred time captured');
    if (call.askedPricing) add(5, 'Asked about pricing (buying signal)');
    if (call.status === 'escalated') add(10, 'Urgent need — needs immediate follow-up');
    if (call.intentHistory && call.intentHistory.indexOf('booking') !== -1 && call.status !== 'booked') {
      add(10, 'Showed booking intent');
    }
    score = Math.min(100, score);
    var grade = score >= 70 ? 'Hot' : score >= 40 ? 'Warm' : 'Cold';
    return { score: score, grade: grade, reasons: reasons };
  }

  function nextActionFor(call) {
    if (!call) return '—';
    switch (call.status) {
      case 'booked': return 'Send WhatsApp confirmation + reminder before the appointment.';
      case 'escalated': return 'Call back immediately — urgent/emergency caller.';
      case 'handoff': return 'Team member to follow up on the handoff.';
      default:
        return call.outcome === 'reschedule_request'
          ? 'Confirm the reschedule/cancel on WhatsApp.'
          : 'Send a missed-call rescue WhatsApp and invite them to book.';
    }
  }

  function summarizeCall(call, preset) {
    var lead = scoreLead(call);
    var mainIntent = 'unknown';
    (call.intentHistory || []).forEach(function (i) {
      if (i !== 'greeting' && i !== 'unknown') mainIntent = i;
    });
    var lines = [
      '📞 Call summary — ' + (preset ? preset.businessName : call.businessName),
      'Outcome: ' + (call.outcome || call.status),
      'Main intent: ' + mainIntent,
      'Caller: ' + (call.callerName || 'Not captured'),
      'Service: ' + (call.service || 'Not identified'),
      'Preferred time: ' + (call.preferredTime || 'Not captured'),
      'Lead score: ' + lead.score + '/100 (' + lead.grade + ')',
      'Turns: ' + call.transcript.length,
      'Next action: ' + nextActionFor(call)
    ];
    return {
      outcome: call.outcome || call.status,
      status: call.status,
      mainIntent: mainIntent,
      callerName: call.callerName || '',
      service: call.service || '',
      preferredTime: call.preferredTime || '',
      leadScore: lead.score,
      leadGrade: lead.grade,
      scoreReasons: lead.reasons,
      turns: call.transcript.length,
      nextAction: nextActionFor(call),
      text: lines.join('\n')
    };
  }

  /* ------------------------------------------------------------------ */
  /* Missed-call rescue templates                                        */
  /* ------------------------------------------------------------------ */

  var RESCUE_REASONS = {
    missed: { en: 'we missed your call', ur: 'aap ki call miss ho gayi' },
    after_hours: { en: 'you called outside our hours', ur: 'aap ne timings ke baad call ki' },
    busy: { en: 'our line was busy', ur: 'hamari line busy thi' }
  };

  function rescueTemplates(preset, options) {
    options = options || {};
    var name = String(options.callerName || '').trim();
    var reasonKey = RESCUE_REASONS[options.reason] ? options.reason : 'missed';
    var reason = RESCUE_REASONS[reasonKey];
    var firstService = preset.services && preset.services[0] ? preset.services[0].name : 'an appointment';
    var hi = name ? 'Hi ' + name + ', ' : 'Hi, ';
    var salam = name ? 'Assalam o alaikum ' + name + ', ' : 'Assalam o alaikum, ';
    var sms = hi + 'sorry ' + reason.en + ' at ' + preset.businessName +
      '. Reply to this message or call ' + preset.phone + ' to book (' + preset.hours + '). — ' + preset.businessName;
    var whatsappEn = hi + 'sorry ' + reason.en + ' at *' + preset.businessName + '* 🙏\n' +
      'I can help you book right here — just reply with the service you need (e.g. ' + firstService + ') and a day/time that suits you.\n' +
      '🕐 ' + preset.hours + '\n📍 ' + preset.address;
    var whatsappUr = salam + 'maazrat, ' + reason.ur + ' (*' + preset.businessName + '*) 🙏\n' +
      'Aap yahin appointment book kar sakte hain — bas service ka naam (masalan ' + firstService + ') aur din/time bata dein.\n' +
      '🕐 ' + preset.hours + '\n📍 ' + preset.address;
    return {
      sms: sms,
      whatsappEn: whatsappEn,
      whatsappUr: whatsappUr,
      waLink: options.callerPhone ? waLink(options.callerPhone, whatsappEn) : '',
      charCount: sms.length,
      smsSegments: Math.max(1, Math.ceil(sms.length / 160))
    };
  }

  /* ------------------------------------------------------------------ */
  /* Analytics                                                           */
  /* ------------------------------------------------------------------ */

  function analytics(calls) {
    var list = Array.isArray(calls) ? calls : [];
    var byOutcome = {}, byIntent = {}, byPreset = {};
    var bookings = 0, escalations = 0, handoffs = 0, scoreSum = 0;
    list.forEach(function (c) {
      var outcome = c.outcome || c.status || 'unknown';
      byOutcome[outcome] = (byOutcome[outcome] || 0) + 1;
      byPreset[c.presetId || 'unknown'] = (byPreset[c.presetId || 'unknown'] || 0) + 1;
      if (c.status === 'booked') bookings++;
      if (c.status === 'escalated') escalations++;
      if (c.status === 'handoff') handoffs++;
      scoreSum += scoreLead(c).score;
      (c.intentHistory || []).forEach(function (i) { byIntent[i] = (byIntent[i] || 0) + 1; });
    });
    var total = list.length;
    function pct(n) { return total ? Math.round((n / total) * 1000) / 10 : 0; }
    return {
      totalCalls: total,
      bookings: bookings,
      escalations: escalations,
      handoffs: handoffs,
      bookingRate: pct(bookings),
      escalationRate: pct(escalations),
      handoffRate: pct(handoffs),
      avgLeadScore: total ? Math.round((scoreSum / total) * 10) / 10 : 0,
      byOutcome: byOutcome,
      byIntent: byIntent,
      byPreset: byPreset
    };
  }

  /* ------------------------------------------------------------------ */
  /* Validation + export                                                 */
  /* ------------------------------------------------------------------ */

  function validateBusiness(preset) {
    var errors = [], warnings = [];
    if (!preset || typeof preset !== 'object') {
      return { valid: false, errors: ['Business profile is missing.'], warnings: [] };
    }
    if (!String(preset.businessName || '').trim()) errors.push('Business name is required.');
    if (!String(preset.phone || '').trim()) errors.push('Phone number is required.');
    else if (!isValidPhone(preset.phone)) errors.push('Phone number looks invalid — use e.g. 0300 1234567.');
    if (!String(preset.hours || '').trim()) warnings.push('Opening hours are empty — callers will ask.');
    if (!String(preset.address || '').trim()) warnings.push('Address is empty — location questions cannot be answered.');
    if (!Array.isArray(preset.services) || preset.services.length === 0) {
      errors.push('Add at least one service so the receptionist can book.');
    } else {
      preset.services.forEach(function (s, i) {
        if (!String(s.name || '').trim()) errors.push('Service #' + (i + 1) + ' has no name.');
        if (!(Number(s.price) >= 0)) errors.push('Service "' + (s.name || i + 1) + '" has an invalid price.');
      });
    }
    return { valid: errors.length === 0, errors: errors, warnings: warnings };
  }

  function exportPayload(preset, calls, now) {
    return {
      app: 'ai-receptionist-simulator',
      version: 1,
      exportedAt: now || null,
      business: {
        id: preset.id, businessName: preset.businessName, city: preset.city,
        phone: preset.phone, hours: preset.hours, address: preset.address,
        services: preset.services
      },
      analytics: analytics(calls),
      calls: (calls || []).map(function (c) {
        var s = summarizeCall(c, preset);
        return {
          id: c.id, presetId: c.presetId, status: c.status, outcome: s.outcome,
          callerName: s.callerName, service: s.service, preferredTime: s.preferredTime,
          leadScore: s.leadScore, leadGrade: s.leadGrade, nextAction: s.nextAction,
          transcript: c.transcript
        };
      })
    };
  }

  /* ------------------------------------------------------------------ */
  /* Caller scenarios (scripted demos)                                   */
  /* ------------------------------------------------------------------ */

  var SCENARIOS = [
    { id: 'dental-booking-en', presetId: 'dental', title: 'Dental booking (English)',
      caller: 'Ayesha', language: 'en',
      turns: ['Hi, I want to book a teeth cleaning', 'Ayesha Khan', 'Tomorrow at 5 PM', 'Yes, confirm'] },
    { id: 'dental-emergency-ur', presetId: 'dental', title: 'Dental emergency (Roman Urdu)',
      caller: 'Bilal', language: 'ur',
      turns: ['Assalam o alaikum, mere daant mein shadeed dard hai aur khoon beh raha hai'] },
    { id: 'salon-pricing-ur', presetId: 'salon', title: 'Salon price → booking (Roman Urdu)',
      caller: 'Mahnoor', language: 'ur',
      turns: ['Aoa, bridal makeup ke charges kitne hain?', 'Theek hai, appointment book karni hai', 'Mahnoor Fatima', 'Kal shaam 4 baje', 'Haan, kar dein'] },
    { id: 'plumber-burst-pipe', presetId: 'plumber', title: 'Plumber: burst pipe emergency',
      caller: 'Usman', language: 'en',
      turns: ['Help! A pipe burst and the kitchen is flooding'] },
    { id: 'plumber-leak-booking', presetId: 'plumber', title: 'Plumber: leak repair booking',
      caller: 'Hassan', language: 'en',
      turns: ['I need to book a visit for a leak repair', 'Hassan Raza', 'Today evening 7 PM', 'Yes'] },
    { id: 'clinic-hours-faq', presetId: 'clinic', title: 'Clinic: hours + Sehat Card FAQ',
      caller: 'Fatima', language: 'en',
      turns: ['Hello, what are your timings?', 'Do you accept Sehat Card?', 'Where are you located?'] },
    { id: 'human-handoff', presetId: 'clinic', title: 'Caller asks for a human',
      caller: 'Ali', language: 'en',
      turns: ['I want to talk to a real person please'] },
    { id: 'reschedule-ur', presetId: 'dental', title: 'Reschedule request (Roman Urdu)',
      caller: 'Zainab', language: 'ur',
      turns: ['Mujhe apni appointment ka time badalna hai, kal nahi aa sakti'] },
    { id: 'unknown-handoff', presetId: 'salon', title: 'Unclear caller → safe handoff',
      caller: 'Unknown', language: 'en',
      turns: ['Blah zqx wobble', 'Frobnicate the widget please'] }
  ];

  function getScenario(id) {
    var found = SCENARIOS.filter(function (s) { return s.id === id; })[0];
    return found ? clone(found) : null;
  }

  /** Run a whole scenario headlessly (used by tests + "play" preview). */
  function runScenario(scenarioId) {
    var scenario = getScenario(scenarioId);
    if (!scenario) return null;
    var preset = getPreset(scenario.presetId);
    var call = startCall(preset, { language: scenario.language });
    var results = scenario.turns.map(function (t) { return processCallerTurn(call, preset, t); });
    if (call.status === 'active') endCall(call);
    return { scenario: scenario, preset: preset, call: call, results: results, summary: summarizeCall(call, preset) };
  }

  return {
    PRESETS: PRESETS, SCENARIOS: SCENARIOS,
    getPreset: getPreset, listPresets: listPresets,
    norm: norm, formatPrice: formatPrice, normalizePhone: normalizePhone,
    isValidPhone: isValidPhone, waLink: waLink,
    detectLanguage: detectLanguage, detectIntent: detectIntent,
    matchService: matchService, matchFaq: matchFaq,
    startCall: startCall, processCallerTurn: processCallerTurn, endCall: endCall,
    scoreLead: scoreLead, summarizeCall: summarizeCall, nextActionFor: nextActionFor,
    rescueTemplates: rescueTemplates, RESCUE_REASONS: RESCUE_REASONS,
    analytics: analytics, validateBusiness: validateBusiness,
    exportPayload: exportPayload, getScenario: getScenario, runScenario: runScenario,
    looksLikeTime: looksLikeTime, looksLikeName: looksLikeName, cleanName: cleanName
  };
});
