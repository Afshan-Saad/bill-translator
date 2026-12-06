// Offline test: feeds a hand-typed model output for training bill KESC_0008 through
// normalize + answers (no API call). Run: npm test
import assert from 'node:assert';
import { normalize } from '../src/normalize.js';
import { answerQuestion, STANDARD_QUESTIONS } from '../src/answers.js';

const raw = {
  provider: 'KE', tariff: 'A1-R', sanctioned_load_kw: 3, bill_month: 'Apr-26', reading_date: '03-Apr-26', issue_date: '07-Apr-2026', due_date: '21st Apr 2026',
  previous_reading: 8819, current_reading: 8970, units_consumed: 151,
  charges: [{ type: 'fixed', amount: '900.00' }, { type: 'energy', amount: 1054 }, { type: 'energy', amount: 663.51 }, { type: 'quarterly_adjustment', amount: 52.91 }, { type: 'fpa', amount: 125.27 }, { type: 'surcharge', amount: 64.93 }],
  total_charges: '2,860.62',
  taxes: [{ type: 'electricity_duty', amount: 29.41 }, { type: 'gst', amount: 520.21 }, { type: 'municipal_tax', amount: 20 }],
  total_taxes: 569.62, current_bill: 3430.24, arrears: -0.53, payable_within_due_date: 3430, payable_after_due_date: 3716,
  extra: {
    net_metering: false, net_metering_evidence: [], fpa_reference_month: 'Feb-26', fpa_total: null,
    late_payment: [{ period: '22-Apr - 24-Apr (5% LPS)', surcharge: 143.03, payable: 3574 }, { period: 'After 24-Apr (10% LPS)', surcharge: 286.06, payable: 3716 }],
    history: [
      ['2025-04', 141], ['2025-05', 138], ['2025-06', 197], ['2025-07', 239], ['2025-08', 203], ['2025-09', 176], ['2025-10', 173],
      ['2025-11', 187], ['2025-12', 124], ['2026-01', 96], ['2026-02', 88], ['2026-03', 115], ['2026-04', 151],
    ].map(([month, units]) => ({ month, units, bill: null, payment: null }))
      .map((h) => ({ ...h, ...({ '2026-03': { bill: 2577.31, payment: 2577 }, '2026-02': { bill: 2782.51, payment: 2783 }, '2026-01': { bill: 2780.55, payment: 2780 } }[h.month] || {}) })),
  },
};

const bill = normalize(raw, 'KESC_0008');
assert.equal(bill.level1.bill_month, '2026-04');
assert.equal(bill.level1.due_date, '2026-04-21');
assert.equal(bill.level1.total_charges, 2860.62);
assert.equal(Object.keys(bill.level1).length, 18);

for (const k of Object.keys(STANDARD_QUESTIONS)) console.log(`${k}: ${answerQuestion(k, bill)}\n`);
assert.match(answerQuestion('Q2', bill), /July 2025 with 239/);
assert.match(answerQuestion('Q5', bill), /151 units in April 2026 versus 141 units in April 2025/);
console.log('All tests passed.');
