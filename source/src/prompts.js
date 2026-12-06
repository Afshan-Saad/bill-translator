// All prompts sent to the AI model live in this file (needed for the "AI API prompts" submission item).

export const EXTRACTION_PROMPT = `You read Pakistani electricity bills (K-Electric "KE", LESCO, IESCO). The image may be tilted, a phone photo, partly Urdu, and personal data is hidden under grey boxes.
Return ONE JSON object, exactly this shape (use null when a value is not printed, blank, under a grey box or unreadable; never guess):
{
 "provider": "KE|LESCO|IESCO",
 "tariff": string,               // exactly as printed, e.g. "A1-R", "A-1a(01)"
 "sanctioned_load_kw": number,   // labelled Sanc Load / S.Load / San Load (NOT MDI, NOT Conn Load)
 "bill_month": "YYYY-MM",
 "reading_date": "YYYY-MM-DD", "issue_date": "YYYY-MM-DD", "due_date": "YYYY-MM-DD",
 "previous_reading": number, "current_reading": number, "units_consumed": number,
 "charges": [{"type": "energy|fixed|fpa|quarterly_adjustment|surcharge|meter_rent|subsidy|other", "amount": number}],
 "total_charges": number,
 "taxes": [{"type": "gst|electricity_duty|income_tax|municipal_tax|other_tax", "amount": number}],
 "total_taxes": number,
 "current_bill": number, "arrears": number,
 "payable_within_due_date": number, "payable_after_due_date": number,
 "extra": {
   "net_metering": boolean,
   "net_metering_evidence": [string],   // short phrases seen on the bill, e.g. "Net Metering Benefit line", "NET METERING CONNECTION label", "Import/Export readings"
   "fpa_reference_month": "YYYY-MM" or null,  // the month the FPA/FCA relates to, e.g. "FCA :Apr-26" -> "2026-04"; may be stated in Urdu text
   "fpa_total": number or null,               // total FPA/FCA amount printed anywhere (e.g. "Total FPA")
   "late_payment": [{"period": string, "surcharge": number or null, "payable": number or null}],  // every late-payment option printed, e.g. {"period":"Till 12-Oct-26","surcharge":139,"payable":3674}
   "history": [{"month": "YYYY-MM", "units": number or null, "bill": number or null, "payment": number or null}],
   "notes": string
 }
}
Rules:
- Values exactly as printed. No recalculating, rounding or correcting. Numbers only: remove "Rs.", commas. "38209CR" or a credit = negative (-38209).
- Dates: "22nd Sep 2026" -> "2026-09-22", "25 SEP 26" -> "2026-09-25", "MAR 2026"/"Mar-26" -> "2026-03".
- due_date = last date to pay without late surcharge.
- charges: one entry per printed line of the charges section, skip blank or 0 lines, keep duplicates (e.g. two Uniform Quarterly Adjustment lines). energy = variable/units cost (Variable Off Peak, Variable Upto 100 Units, Cost of Electricity); fixed = Fixed Charges; fpa = FPA/FCA; quarterly_adjustment = QTA/Uniform Quarterly Adjustment; surcharge = Additional Surcharge (PHL), F.C Surcharge; meter_rent = meter/service rent; subsidy = subsidy/relief (negative).
- taxes: one entry per line of the taxes/government section, classified by section not name. Sales tax/GST -> gst; Electricity Duty/ED -> electricity_duty; Income tax -> income_tax; MUCT (KMC) -> municipal_tax; extra/further tax, TV fee -> other_tax. If only one combined tax amount is printed, taxes = [] and put it in total_taxes.
- KE layout: charges are lines above "Electricity Charges" (= total_charges); taxes are lines between that and "Taxes and Duties" (= total_taxes); current_bill = "Electricity Charges for current month"; arrears = "Previous Dues"; net metering benefit is NOT a charge line.
- LESCO/IESCO summary layout ("BILL CHARGES BREAKDOWN"): "Total Electricity Charges" -> one energy charge; "Subsidies" -> subsidy (negative, skip if blank/0); "Net Electricity Charges" -> total_charges; a single "Taxes" amount -> taxes [] and total_taxes; "Total FPA" -> fpa charge; "Current Bill" -> current_bill; "Arrears" -> arrears (keep sign, null if blank). Ignore the % numbers next to labels.
- payable_after_due_date: if several late amounts exist, use the highest. If the bill says "NOT TO BE PAID" or credit, use the printed credit value (negative) or null if none printed.
- previous/current reading: when several meter rows exist (net metering, peak/off-peak), use the first main row.
- history: every month from the usage/bill history (KE: 13 Month Usage History bars + Billing & Payment History table merged by month; LESCO/IESCO: BILL HISTORY table). Read numbers carefully; negative units are exports.
- NEVER include names, addresses, CNIC, account, reference, consumer, contract or meter numbers.
Return only the JSON.`;

export function chatPrompt(question, bill, facts) {
  return `You explain an electricity bill to a customer in plain English (even if they write in Urdu or Roman Urdu, answer in English unless they ask for Urdu).
Use ONLY the bill data and pre-computed facts below. Do not use outside tariff/rate knowledge. If a needed value is missing, say the bill does not show it.
Get numbers right; label estimates and say how you got them. If the question is ambiguous, state your interpretation. Never reveal personal identifiers. Keep it to 2-5 sentences.

BILL DATA (JSON):
${JSON.stringify(bill)}

PRE-COMPUTED FACTS (already correct, reuse them):
${facts}

QUESTION: ${question}`;
}
