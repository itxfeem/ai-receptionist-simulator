'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');

test('presets: all four business types exist with services + FAQs', () => {
  const ids = L.listPresets().map(p => p.id).sort();
  assert.deepEqual(ids, ['clinic', 'dental', 'plumber', 'salon']);
  for (const id of ids) {
    const p = L.getPreset(id);
    assert.ok(p.businessName && p.phone && p.hours && p.address, id);
    assert.ok(p.services.length >= 4, id + ' services');
    assert.ok(p.faqs.length >= 3, id + ' faqs');
    assert.ok(p.greetingEn && p.greetingUr, id + ' greetings');
  }
  // Unknown preset falls back safely instead of crashing.
  assert.equal(L.getPreset('nope').id, 'dental');
});

test('phone helpers: Pakistani local numbers normalise for wa.me', () => {
  assert.equal(L.normalizePhone('0300 1234567'), '923001234567');
  assert.equal(L.normalizePhone('+92 300 1234567'), '923001234567');
  assert.equal(L.normalizePhone(''), '');
  assert.ok(L.isValidPhone('0300 1234567'));
  assert.ok(!L.isValidPhone('123'));
  assert.match(L.waLink('0300 1234567', 'Hi there'), /^https:\/\/wa\.me\/923001234567\?text=Hi%20there$/);
});

test('formatPrice handles valid and invalid amounts', () => {
  assert.equal(L.formatPrice(1500), 'Rs 1,500');
  assert.equal(L.formatPrice(-5), '—');
  assert.equal(L.formatPrice('abc'), '—');
});

test('intent detection: English booking / pricing / hours / location', () => {
  const p = L.getPreset('dental');
  assert.equal(L.detectIntent('I want to book an appointment', p).intent, 'booking');
  assert.equal(L.detectIntent('How much does cleaning cost?', p).intent, 'pricing');
  assert.equal(L.detectIntent('What are your timings?', p).intent, 'hours');
  assert.equal(L.detectIntent('Where are you located?', p).intent, 'location');
  assert.equal(L.detectIntent('Hello there', p).intent, 'greeting');
});

test('intent detection: Roman Urdu booking / pricing / hours', () => {
  const p = L.getPreset('salon');
  const price = L.detectIntent('Bridal makeup ke charges kitne hain?', p);
  assert.equal(price.intent, 'pricing');
  assert.equal(price.language, 'ur');
  assert.equal(price.service.name, 'Bridal Makeup');
  assert.equal(L.detectIntent('Mujhe appointment chahiye', p).intent, 'booking');
  assert.equal(L.detectIntent('Salon kab khulta hai?', p).intent, 'hours');
  assert.equal(L.detectIntent('Aap kahan hain, pata bata dein', p).intent, 'location');
});

test('intent priority: emergency and human beat booking', () => {
  const p = L.getPreset('dental');
  assert.equal(L.detectIntent('Emergency! I need to book, severe pain and bleeding', p).intent, 'emergency');
  assert.equal(L.detectIntent('Book me in, actually let me talk to a real person', p).intent, 'human');
  assert.equal(L.detectIntent('Mere daant mein shadeed dard hai', p).intent, 'emergency');
  assert.equal(L.detectIntent('Insaan se baat karwa dein', p).intent, 'human');
});

test('service matching: keywords, names and numeric choice', () => {
  const p = L.getPreset('plumber');
  assert.equal(L.matchService('my nalka is leaking', p).name, 'Leak Repair');
  assert.equal(L.matchService('2', p).name, 'Drain Unblocking');
  assert.equal(L.matchService('something unrelated', p), null);
  assert.equal(L.matchService('', p), null);
});

test('full English booking flow books and scores as a hot lead', () => {
  const r = L.runScenario('dental-booking-en');
  assert.equal(r.call.status, 'booked');
  assert.equal(r.call.service, 'Teeth Cleaning');
  assert.equal(r.call.callerName, 'Ayesha Khan');
  assert.match(r.call.preferredTime, /Tomorrow/);
  assert.equal(r.summary.leadGrade, 'Hot');
  assert.ok(r.summary.leadScore >= 70);
  assert.match(r.summary.text, /Outcome: appointment_booked/);
});

test('Roman Urdu price-then-book flow keeps language and service', () => {
  const r = L.runScenario('salon-pricing-ur');
  assert.equal(r.call.status, 'booked');
  assert.equal(r.call.language, 'ur');
  assert.equal(r.call.service, 'Bridal Makeup');
  assert.ok(r.call.askedPricing);
  // AI replies after the switch should be Roman Urdu.
  assert.match(r.results[0].reply, /charges/);
});

test('emergency scenarios escalate immediately (EN + Roman Urdu)', () => {
  for (const id of ['dental-emergency-ur', 'plumber-burst-pipe']) {
    const r = L.runScenario(id);
    assert.equal(r.call.status, 'escalated', id);
    assert.equal(r.call.outcome, 'emergency_escalation', id);
    assert.match(r.results[0].reply, /1122|priority|alert/i, id);
  }
});

test('human request and complaint hand off to the team', () => {
  const r = L.runScenario('human-handoff');
  assert.equal(r.call.status, 'handoff');
  assert.equal(r.call.outcome, 'human_handoff');

  const p = L.getPreset('clinic');
  const call = L.startCall(p);
  const res = L.processCallerTurn(call, p, 'I have a complaint, very disappointed');
  assert.equal(res.action, 'handoff');
  assert.equal(call.outcome, 'complaint_handoff');
});

test('unclear caller is clarified once, then handed off (never loops)', () => {
  const r = L.runScenario('unknown-handoff');
  assert.equal(r.results[0].action, 'clarify');
  assert.equal(r.results[1].action, 'handoff');
  assert.equal(r.call.outcome, 'unresolved_handoff');
});

test('reschedule request completes with a follow-up outcome', () => {
  const r = L.runScenario('reschedule-ur');
  assert.equal(r.call.status, 'completed');
  assert.equal(r.call.outcome, 'reschedule_request');
  assert.match(r.summary.nextAction, /WhatsApp/);
});

test('clinic hours / FAQ / location answers come from the preset', () => {
  const r = L.runScenario('clinic-hours-faq');
  assert.match(r.results[0].reply, /9 AM/);
  assert.match(r.results[1].reply, /Sehat Card/);
  assert.match(r.results[2].reply, /Jail Road/);
});

test('booking validation: bad name and bad time are re-asked, not accepted', () => {
  const p = L.getPreset('dental');
  const call = L.startCall(p);
  L.processCallerTurn(call, p, 'Book a dental checkup');
  let res = L.processCallerTurn(call, p, '12345');
  assert.equal(res.action, 'ask_name');
  assert.equal(call.callerName, '');
  res = L.processCallerTurn(call, p, 'My name is Ahmed Ali');
  assert.equal(call.callerName, 'Ahmed Ali');
  assert.equal(res.action, 'ask_time');
  res = L.processCallerTurn(call, p, 'whenever really');
  assert.equal(res.action, 'ask_time');
  res = L.processCallerTurn(call, p, 'Saturday morning');
  assert.equal(res.action, 'ask_confirm');
  res = L.processCallerTurn(call, p, 'maybe');
  assert.equal(res.action, 'ask_confirm');
  res = L.processCallerTurn(call, p, 'No, change it');
  assert.equal(res.action, 'ask_time');
  L.processCallerTurn(call, p, 'Sunday 11 AM');
  res = L.processCallerTurn(call, p, 'Yes');
  assert.equal(res.action, 'booked');
});

test('empty input and turns after call end are handled safely', () => {
  const p = L.getPreset('salon');
  const call = L.startCall(p);
  const res = L.processCallerTurn(call, p, '   ');
  assert.equal(res.action, 'clarify');
  assert.equal(call.status, 'active');
  L.processCallerTurn(call, p, 'Talk to a human');
  const after = L.processCallerTurn(call, p, 'Hello?');
  assert.equal(after.action, 'error');
  assert.ok(after.error);
});

test('pricing question mid-booking is answered without losing the flow', () => {
  const p = L.getPreset('dental');
  const call = L.startCall(p);
  L.processCallerTurn(call, p, 'I want to book an appointment');
  assert.equal(call.stage, 'booking_service');
  const res = L.processCallerTurn(call, p, 'Root canal ke charges kitne hain?');
  assert.equal(res.action, 'answer');
  assert.match(res.reply, /18,000/);
  const res2 = L.processCallerTurn(call, p, '2');
  assert.equal(call.service, 'Teeth Cleaning');
  assert.equal(res2.action, 'ask_name');
});

test('lead scoring: booked > interested > unknown, capped at 100', () => {
  const booked = L.runScenario('plumber-leak-booking').call;
  const unknown = L.runScenario('unknown-handoff').call;
  assert.ok(L.scoreLead(booked).score > L.scoreLead(unknown).score);
  assert.ok(L.scoreLead(booked).score <= 100);
  assert.equal(L.scoreLead(null).grade, 'Cold');
  assert.ok(L.scoreLead(booked).reasons.length >= 3);
});

test('missed-call rescue templates: SMS, WhatsApp EN/UR, wa.me link', () => {
  const p = L.getPreset('dental');
  const t = L.rescueTemplates(p, { callerName: 'Sara', callerPhone: '0300 9998887', reason: 'after_hours' });
  assert.match(t.sms, /Sara/);
  assert.match(t.sms, /Bright Smile Dental/);
  assert.match(t.whatsappEn, /outside our hours/);
  assert.match(t.whatsappUr, /Assalam o alaikum Sara/);
  assert.match(t.waLink, /^https:\/\/wa\.me\/923009998887\?text=/);
  assert.ok(t.smsSegments >= 1 && t.charCount === t.sms.length);
  // Unknown reason + no name/phone still produces usable templates.
  const bare = L.rescueTemplates(p, { reason: 'bogus' });
  assert.match(bare.sms, /missed your call/);
  assert.equal(bare.waLink, '');
});

test('analytics aggregates outcomes, rates and intents', () => {
  const calls = ['dental-booking-en', 'plumber-burst-pipe', 'human-handoff', 'salon-pricing-ur']
    .map(id => L.runScenario(id).call);
  const a = L.analytics(calls);
  assert.equal(a.totalCalls, 4);
  assert.equal(a.bookings, 2);
  assert.equal(a.escalations, 1);
  assert.equal(a.handoffs, 1);
  assert.equal(a.bookingRate, 50);
  assert.ok(a.avgLeadScore > 0);
  assert.ok(a.byIntent.booking >= 1);
  assert.deepEqual(L.analytics([]).totalCalls, 0);
  assert.equal(L.analytics(null).bookingRate, 0);
});

test('business validation catches missing name/phone/services', () => {
  assert.ok(L.validateBusiness(L.getPreset('clinic')).valid);
  const bad = L.validateBusiness({ businessName: '', phone: '12', services: [] });
  assert.ok(!bad.valid);
  assert.ok(bad.errors.length >= 3);
  assert.ok(!L.validateBusiness(null).valid);
  const warn = L.validateBusiness({ ...L.getPreset('salon'), address: '', hours: '' });
  assert.ok(warn.valid && warn.warnings.length === 2);
});

test('export payload is JSON-safe and carries summary + analytics', () => {
  const p = L.getPreset('dental');
  const calls = [L.runScenario('dental-booking-en').call];
  const payload = L.exportPayload(p, calls, '2026-12-24T00:00:00.000Z');
  const roundTripped = JSON.parse(JSON.stringify(payload));
  assert.equal(roundTripped.app, 'ai-receptionist-simulator');
  assert.equal(roundTripped.analytics.bookings, 1);
  assert.equal(roundTripped.calls[0].service, 'Teeth Cleaning');
  assert.ok(roundTripped.calls[0].transcript.length >= 5);
});

test('every shipped scenario runs end-to-end without throwing', () => {
  assert.ok(L.SCENARIOS.length >= 8);
  for (const s of L.SCENARIOS) {
    const r = L.runScenario(s.id);
    assert.ok(r, s.id);
    assert.notEqual(r.call.status, 'active', s.id + ' should reach an outcome');
    assert.ok(r.summary.text.includes('Lead score'), s.id);
  }
  assert.equal(L.runScenario('does-not-exist'), null);
});

test('endCall closes an active call as completed, idempotently', () => {
  const p = L.getPreset('clinic');
  const call = L.startCall(p);
  L.endCall(call, '2026-12-24T10:00:00.000Z');
  assert.equal(call.status, 'completed');
  assert.equal(call.outcome, 'caller_hung_up');
  L.endCall(call);
  assert.equal(call.status, 'completed');
});
