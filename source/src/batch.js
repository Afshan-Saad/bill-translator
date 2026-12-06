// Generates output/level1.csv and output/level2.csv from the template CSVs and a folder of bill images.
// Usage: node src/batch.js [--bills data/test/bills] [--csv data/test/csv] [--out ../output]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { extractBill, mimeFromName } from './extract.js';
import { answerQuestion, findStandardId } from './answers.js';
import { emptyLevel1, providerFromId } from './normalize.js';
import './env.js';

function findImage(dir, billId) {
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp', '.PNG', '.JPG', '.JPEG']) {
    const p = path.join(dir, billId + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export async function runBatch({ billsDir, csvDir, outDir, log = console.log }) {
  const t1 = path.join(csvDir, 'level1.csv');
  const t2 = path.join(csvDir, 'level2.csv');
  for (const p of [billsDir, t1, t2]) if (!fs.existsSync(p)) throw new Error(`Not found: ${path.resolve(p)}`);

  const rows1 = parse(fs.readFileSync(t1, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
  const rows2 = parse(fs.readFileSync(t2, 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
  const bills = {};
  const ids = [...new Set([...rows1.map((r) => r.bill_id), ...rows2.map((r) => r.bill_id)])];

  for (const [i, id] of ids.entries()) {
    const img = findImage(billsDir, id);
    try {
      if (!img) throw new Error('image file not found');
      log(`[${i + 1}/${ids.length}] Reading ${path.basename(img)} ...`);
      bills[id] = await extractBill(fs.readFileSync(img), mimeFromName(img), id);
    } catch (err) {
      log(`  ! ${id}: ${err.message}`);
      bills[id] = { error: err.message };
    }
  }

  const out1 = rows1.map((r) => {
    const b = bills[r.bill_id];
    const l1 = b?.level1 || emptyLevel1(providerFromId(r.bill_id));
    return { bill_id: r.bill_id, json: JSON.stringify(l1) };
  });
  const out2 = rows2.map((r) => {
    const b = bills[r.bill_id];
    const qid = /^Q\d+$/.test(r.question_id) ? r.question_id : findStandardId(r.question);
    let answer = b?.level1 ? answerQuestion(qid, b) : null;
    if (!answer) answer = b?.error ? `Sorry, this bill could not be read (${b.error}), so I cannot answer.` : 'Sorry, I cannot answer this question from the bill.';
    return { bill_id: r.bill_id, question_id: r.question_id, question: r.question, answer };
  });

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'level1.csv'), stringify(out1, { header: true, columns: ['bill_id', 'json'] }), 'utf8');
  fs.writeFileSync(path.join(outDir, 'level2.csv'), stringify(out2, { header: true, columns: ['bill_id', 'question_id', 'question', 'answer'] }), 'utf8');
  const failed = Object.values(bills).filter((b) => b.error).length;
  log(`Done: ${out1.length} rows -> level1.csv, ${out2.length} rows -> level2.csv in ${path.resolve(outDir)}${failed ? ` (${failed} bill(s) failed)` : ''}`);
  return { level1Rows: out1.length, level2Rows: out2.length, failed, outDir: path.resolve(outDir) };
}

// Command-line entry point
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name, def) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : def; };
  runBatch({
    billsDir: arg('--bills', process.env.BILLS_DIR || 'data/test/bills'),
    csvDir: arg('--csv', process.env.CSV_DIR || 'data/test/csv'),
    outDir: arg('--out', process.env.OUTPUT_DIR || '../output'),
  }).catch((e) => { console.error('Error:', e.message); process.exit(1); });
}
