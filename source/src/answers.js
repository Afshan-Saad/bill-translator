// Level 2: answers the 12 standard questions with plain code (exact math, zero AI cost).
// Input: { level1, extra } from extract.js

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const r2 = (n) => Math.round(n * 100) / 100;
const fmtN = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pkr = (n) => `PKR ${fmtN(n)}`;
const units = (n) => `${fmtN(n)} unit${Math.abs(n) === 1 ? '' : 's'}`;
const pct = (a, b) => (b ? `${fmtN(r2((Math.abs(a) / Math.abs(b)) * 100))}%` : 'n/a');
const sum = (a) => a.reduce((s, x) => s + x, 0);
const avg = (a) => (a.length ? sum(a) / a.length : null);

export function monthName(ym) {
  if (!ym) return 'an unknown month';
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function addMonths(ym, k) {
  const [y, m] = ym.split('-').map(Number);
  const d = y * 12 + (m - 1) + k;
  return `${Math.floor(d / 12)}-${String((d % 12) + 1).padStart(2, '0')}`;
}

// Builds month -> units/bill/payment series, including the current bill month.
function buildContext({ level1: b, extra: e }) {
  const hist = new Map((e.history || []).map((h) => [h.month, { ...h }]));
  let cur = b.bill_month;
  if (!cur && hist.size) cur = addMonths([...hist.keys()].sort().at(-1), 1);
  if (cur) {
    const h = hist.get(cur) || { month: cur, units: null, bill: null, payment: null };
    if (h.units === null) h.units = b.units_consumed;
    if (h.bill === null) h.bill = b.current_bill;
    hist.set(cur, h);
  }
  const all = [...hist.values()].sort((a, c) => a.month.localeCompare(c.month));
  const prev = cur ? all.filter((h) => h.month < cur) : all;
  const prev12 = prev.slice(-12);
  const curUnits = cur ? hist.get(cur)?.units ?? null : b.units_consumed;
  const window12 = cur ? all.filter((h) => h.month > addMonths(cur, -12) && h.month <= cur) : all.slice(-12);
  return { b, e, hist, cur, curUnits, prev12, window12 };
}

const withUnits = (rows) => rows.filter((h) => h.units !== null && h.units !== undefined);
const list = (rows) => rows.map((h) => `${monthName(h.month)} (${fmtN(h.units)})`).join(', ');

function q1(c) {
  const ev = [...c.e.net_metering_evidence];
  const neg = withUnits(c.prev12).filter((h) => h.units < 0);
  if (neg.length) ev.push(`${neg.length} month(s) in the history show negative (exported) units`);
  if (c.b.current_bill !== null && c.b.current_bill < 0) ev.push('the current bill is a credit (negative)');
  if (c.e.net_metering || ev.length) {
    return `This is a net-metered (solar) connection. Evidence on the bill: ${ev.join('; ')}.`;
  }
  return 'This looks like a standard connection. The bill shows no net-metering signs: no "net metering" label or benefit line, no import/export meter readings, and no negative (exported) units in the history.';
}

function q2(c) {
  const rows = withUnits(c.prev12);
  if (!rows.length) return 'The bill does not show a usage history, so I cannot tell which month was highest.';
  const max = Math.max(...rows.map((h) => h.units));
  const top = rows.filter((h) => h.units === max);
  let s = `Looking at the ${rows.length} previous months in the bill history (${monthName(rows[0].month)} to ${monthName(rows.at(-1).month)}), the highest was ${top.map((h) => monthName(h.month)).join(' and ')} with ${units(max)}.`;
  if (c.curUnits !== null && c.curUnits > max) s += ` The current month (${monthName(c.cur)}, ${units(c.curUnits)}) is higher still, so if you include it, the current month is the highest.`;
  if (rows.some((h) => h.units < 0)) s += ' Negative values are net exports from solar, so they count as the lowest.';
  return s;
}

function q3(c) {
  const lines = c.b.charges.filter((x) => x.type === 'fpa');
  const amount = lines.length ? r2(sum(lines.map((x) => x.amount))) : c.e.fpa_total;
  if (amount === null || amount === undefined) return 'The bill does not show a fuel price adjustment (FPA/FCA) charge this month.';
  const kind = amount < 0 ? 'credit' : 'charge';
  const month = c.e.fpa_reference_month
    ? `It relates to fuel costs for ${monthName(c.e.fpa_reference_month)} (fuel adjustments are applied a few months later).`
    : 'The bill does not clearly state which month this fuel adjustment relates to.';
  const parts = lines.length > 1 ? ` It is made up of ${lines.map((x) => pkr(x.amount)).join(' + ')}.` : '';
  return `Your fuel adjustment ${kind} is ${pkr(amount)} on the ${monthName(c.cur)} bill.${parts} ${month}`;
}

function q4(c) {
  const within = c.b.payable_within_due_date;
  const after = c.b.payable_after_due_date;
  const due = c.b.due_date ? ` (due date ${c.b.due_date})` : '';
  if (within !== null && within <= 0) {
    return `Nothing is payable on this bill${due}: the amount is ${pkr(within)}, which is a credit, so no late payment surcharge applies.`;
  }
  const lp = c.e.late_payment.filter((l) => (l.surcharge ?? 0) > 0 || (l.payable ?? 0) > 0);
  if (lp.length) {
    const parts = lp.map((l) => {
      const sur = l.surcharge ?? (l.payable !== null && within !== null ? r2(l.payable - within) : null);
      return `${l.period || 'after the due date'}: surcharge ${sur !== null ? pkr(sur) : 'not shown'}${l.payable !== null ? `, total ${pkr(l.payable)}` : ''}`;
    });
    return `If you pay by the due date${due} you pay ${within !== null ? pkr(within) : 'the printed amount'}. Late payment surcharges: ${parts.join('; ')}. The longer you wait, the higher the surcharge.`;
  }
  if (within !== null && after !== null) {
    return `Paying on time${due} costs ${pkr(within)}. After the due date you would pay ${pkr(after)}, i.e. a late payment surcharge of ${pkr(r2(after - within))}.`;
  }
  return 'The bill does not show the late payment amounts.';
}

function q5(c) {
  if (!c.cur || c.curUnits === null) return 'The bill does not show this month\'s units clearly, so I cannot compare.';
  const ly = addMonths(c.cur, -12);
  const h = c.hist.get(ly);
  if (!h || h.units === null) return `The bill history does not include ${monthName(ly)}, so I cannot compare with the same month last year. This month you used ${units(c.curUnits)}.`;
  const d = r2(c.curUnits - h.units);
  if (d === 0) return `No. You used ${units(c.curUnits)} in ${monthName(c.cur)}, exactly the same as ${monthName(ly)}.`;
  return `${d > 0 ? 'Yes' : 'No'}. You used ${units(c.curUnits)} in ${monthName(c.cur)} versus ${units(h.units)} in ${monthName(ly)}, which is ${units(Math.abs(d))} ${d > 0 ? 'more' : 'less'} (${pct(d, h.units)} ${d > 0 ? 'higher' : 'lower'}).`;
}

function q6(c) {
  const rows = withUnits(c.prev12);
  if (!rows.length) return 'The bill does not show a usage history, so I cannot work out an average.';
  const a = r2(avg(rows.map((h) => h.units)));
  let s = `Your average over the ${rows.length} previous months shown (${monthName(rows[0].month)} to ${monthName(rows.at(-1).month)}) is ${units(a)} per month.`;
  if (c.curUnits !== null) {
    const d = r2(c.curUnits - a);
    s += ` This month (${monthName(c.cur)}) you used ${units(c.curUnits)}, which is ${units(Math.abs(d))} ${d >= 0 ? 'above' : 'below'} average (${pct(d, a)} ${d >= 0 ? 'higher' : 'lower'}).`;
  }
  return s;
}

function q7(c) {
  const rows = withUnits(c.window12.length ? c.window12 : c.prev12);
  const pick = (ms) => rows.filter((h) => ms.includes(Number(h.month.slice(5))));
  const su = pick([6, 7, 8]);
  const wi = pick([12, 1, 2]);
  if (!su.length || !wi.length) return 'The bill history does not include enough summer (June-August) and winter (December-February) months to compare.';
  const sT = sum(su.map((h) => h.units)), wT = sum(wi.map((h) => h.units));
  const sA = r2(sT / su.length), wA = r2(wT / wi.length);
  let s = `Using the latest 12 months shown: summer ${list(su)} totals ${units(sT)} (average ${fmtN(sA)}/month); winter ${list(wi)} totals ${units(wT)} (average ${fmtN(wA)}/month). `;
  const d = r2(sT - wT);
  if (su.length === 3 && wi.length === 3) s += `So you use ${units(Math.abs(d))} ${d >= 0 ? 'more' : 'less'} in summer than in winter (${fmtN(Math.abs(r2(sA - wA)))} units per month on average).`;
  else s += `Some months are missing, so comparing averages: summer is ${fmtN(Math.abs(r2(sA - wA)))} units per month ${sA >= wA ? 'higher' : 'lower'} than winter.`;
  if (rows.some((h) => h.units < 0)) s += ' Note: negative values are net solar exports.';
  return s;
}

function q8(c) {
  const rows = (c.prev12.length ? c.prev12 : []).filter((h) => h.bill !== null);
  const anyPay = rows.some((h) => h.payment !== null);
  if (!rows.length || !anyPay) return 'The bill does not show a month-by-month payment history, so I cannot confirm whether every bill was paid.' + arrearsNote(c);
  const unpaid = [], partial = [], paid = [], credit = [];
  for (const h of rows) {
    if (h.bill <= 0) credit.push(h);
    else if (h.payment === null || h.payment <= 0) unpaid.push(h);
    else if (h.payment < h.bill - 1) partial.push(h);
    else paid.push(h);
  }
  let s = `Of the ${rows.length} months with a bill shown, ${paid.length} were paid in full`;
  if (credit.length) s += `, ${credit.length} had a credit/zero bill so nothing was due`;
  s += '.';
  if (unpaid.length) s += ` No payment is shown for ${unpaid.map((h) => `${monthName(h.month)} (bill ${pkr(h.bill)})`).join(', ')}.`;
  if (partial.length) s += ` Part payment only for ${partial.map((h) => `${monthName(h.month)} (paid ${pkr(h.payment)} of ${pkr(h.bill)})`).join(', ')}.`;
  s += !unpaid.length && !partial.length ? ' So yes, you have been paying every bill.' : ' So not every bill was paid in full.';
  if (rows.length < 12) s += ` (The bill only shows ${rows.length} months of payments.)`;
  return s + arrearsNote(c);
}

function arrearsNote(c) {
  const a = c.b.arrears;
  if (a === null || a === 0) return '';
  return a > 0 ? ` The bill also carries arrears of ${pkr(a)} from earlier unpaid amounts.` : ` Your previous balance is a credit of ${pkr(Math.abs(a))}.`;
}

function q9(c) {
  const rows = withUnits(c.window12.length ? c.window12 : c.prev12).slice(-3);
  if (rows.length < 2) return 'The bill does not show enough recent months to see a trend.';
  const first = rows[0].units, last = rows.at(-1).units;
  const d = r2(last - first);
  const dir = d > 0 ? 'gone up' : d < 0 ? 'gone down' : 'stayed the same';
  return `Your units have ${dir} over the last ${rows.length} months: ${list(rows)}. That is a change of ${d >= 0 ? '+' : '-'}${units(Math.abs(d))}${first ? ` (${pct(d, first)})` : ''} from ${monthName(rows[0].month)} to ${monthName(rows.at(-1).month)}.`;
}

function q10(c) {
  const rows = withUnits(c.window12.length ? c.window12 : c.prev12);
  if (rows.length < 3 || !c.cur) return 'The bill does not show enough usage history to estimate next month.';
  // Least-squares straight line through the months, projected one month ahead.
  const xs = rows.map((h) => monthIndex(h.month)), ys = rows.map((h) => h.units);
  const mx = avg(xs), my = avg(ys);
  const slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / sum(xs.map((x) => (x - mx) ** 2));
  const next = addMonths(c.cur, 1);
  const trend = r2(my + slope * (monthIndex(next) - mx));
  const ly = c.hist.get(addMonths(next, -12));
  const parts = [trend, r2(my)];
  if (ly && ly.units !== null) parts.push(ly.units);
  let est = Math.round(avg(parts));
  if (!c.e.net_metering && est < 0) est = 0;
  let s = `Estimate: about ${units(est)} for ${monthName(next)}. How: from the ${rows.length} months ${monthName(rows[0].month)} to ${monthName(rows.at(-1).month)}, (1) a straight-line trend (${slope >= 0 ? '+' : ''}${fmtN(r2(slope))} units/month) projects ${fmtN(trend)} units, (2) the 12-month average is ${fmtN(r2(my))} units`;
  s += ly && ly.units !== null ? `, and (3) the same month last year (${monthName(ly.month)}) was ${units(ly.units)}. I averaged these ${parts.length} figures.` : `. I averaged these two figures.`;
  return s + ' This is only an estimate; weather and usage changes affect the real figure.';
}
const monthIndex = (ym) => { const [y, m] = ym.split('-').map(Number); return y * 12 + m; };

function q11(c) {
  const rows = (c.window12.length ? c.window12 : c.prev12).filter((h) => h.bill !== null);
  if (rows.length >= 6) {
    const total = r2(sum(rows.map((h) => h.bill)));
    const a = r2(total / rows.length);
    if (a <= 0) return `Over the ${rows.length} months shown your bills total ${pkr(total)}, a net credit, so on average you do not need to set anything aside (solar exports covered your use).`;
    return `Your ${rows.length} monthly bills from ${monthName(rows[0].month)} to ${monthName(rows.at(-1).month)} add up to ${pkr(total)}. Spread evenly, set aside about ${pkr(Math.round(a))} per month (${pkr(total)} ÷ ${rows.length}). This is an estimate based on past bills; it excludes any arrears.`;
  }
  // Few bill amounts printed (e.g. KE): estimate from units x this month's cost per unit.
  const u = withUnits(c.window12);
  if (c.b.current_bill && c.curUnits > 0 && u.length) {
    const rate = c.b.current_bill / c.curUnits;
    const au = avg(u.map((h) => h.units));
    const est = Math.round(au * rate);
    return `Estimate: about ${pkr(est)} per month. The bill only shows ${rows.length} monthly bill amount(s), so I used the ${u.length}-month average usage (${fmtN(r2(au))} units) × this month's average cost per unit (${pkr(c.b.current_bill)} ÷ ${fmtN(c.curUnits)} units = ${pkr(r2(rate))}/unit). Real costs vary because higher-usage months are charged at higher slab rates.`;
  }
  return 'The bill does not show enough past bill amounts or usage to work this out.';
}

function q12(c) {
  const b = c.b;
  if (b.current_bill === null || c.curUnits === null) return 'The bill does not show this month\'s units or amount clearly, so I cannot estimate this.';
  let s = `Taking "last month" as the month on this bill (${monthName(c.cur)}, ${units(c.curUnits)}): if you use the same ${units(c.curUnits)} again, your bill would be roughly ${pkr(b.current_bill)}, the same as this month's current bill, assuming the same tariff, adjustments and taxes`;
  s += c.curUnits > 0 && b.current_bill > 0 ? ` (about ${pkr(r2(b.current_bill / c.curUnits))} per unit).` : '.';
  s += ' Fuel adjustments (FPA) and quarterly adjustments change monthly, so this is an estimate and excludes arrears.';
  const p = c.hist.get(addMonths(c.cur, -1));
  if (p && p.units !== null && p.bill !== null) s += ` If you meant the month before (${monthName(p.month)}, ${units(p.units)}), that bill was ${pkr(p.bill)}.`;
  return s;
}

const HANDLERS = { Q1: q1, Q2: q2, Q3: q3, Q4: q4, Q5: q5, Q6: q6, Q7: q7, Q8: q8, Q9: q9, Q10: q10, Q11: q11, Q12: q12 };

export const STANDARD_QUESTIONS = {
  Q1: 'Is this a net-metered (solar) connection or a standard connection? How did you tell?',
  Q2: 'Which month in the last 12 months had the highest units consumed?',
  Q3: 'How much fuel adjustment am I being charged (shown as FPA or FCA on the bill), and for which month?',
  Q4: "If I don't pay on time, what late payment surcharges will be added?",
  Q5: 'Am I consuming more units than in the same month last year?',
  Q6: 'What are my average monthly units consumed, and how does this month compare?',
  Q7: 'How many more units do I consume in summer (June-August) than in winter (December-February)?',
  Q8: 'Looking at the payments for the 12 months shown on the bill, have I been paying every bill?',
  Q9: 'Have my units consumed gone up or down over the last 3 months?',
  Q10: 'Based on the 12 months trend, how many units should I expect to consume next month?',
  Q11: 'If I wanted to spread my electricity cost evenly across the year, how much should I set aside each month?',
  Q12: 'If I consume the same units as last month, what would my bill be roughly?',
};

export function answerQuestion(qid, bill) {
  const h = HANDLERS[qid];
  if (!h) return null;
  try {
    return h(buildContext(bill));
  } catch (err) {
    return `Sorry, I could not work this out from the bill (${err.message}).`;
  }
}

export function findStandardId(question) {
  const q = question.trim().toLowerCase();
  return Object.keys(STANDARD_QUESTIONS).find((k) => STANDARD_QUESTIONS[k].toLowerCase() === q) || null;
}

export function allFacts(bill) {
  return Object.entries(STANDARD_QUESTIONS).map(([k, q]) => `${k}. ${q}\n-> ${answerQuestion(k, bill)}`).join('\n');
}
