import './env.js';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { extractBill } from './extract.js';
import { answerQuestion, findStandardId, allFacts, STANDARD_QUESTIONS } from './answers.js';
import { callGemini, getModelName, AppError } from './llm.js';
import { chatPrompt } from './prompts.js';
import { runBatch } from './batch.js';

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const bills = new Map(); // id -> { level1, extra } (kept in memory for this session)

app.use(express.json());
app.use(express.static(path.resolve('public')));

app.get('/api/health', (req, res) => {
  const k = process.env.GEMINI_API_KEY;
  res.json({ model: getModelName(), apiKeySet: Boolean(k && k !== 'your-api-key-here'), questions: STANDARD_QUESTIONS });
});

app.post('/api/extract', upload.single('bill'), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError('No file uploaded. Choose a bill image first.', 'NO_FILE', 400);
    const billId = path.parse(req.file.originalname).name;
    const result = await extractBill(req.file.buffer, req.file.mimetype, billId);
    const id = crypto.randomUUID();
    bills.set(id, result);
    res.json({ id, ...result });
  } catch (e) { next(e); }
});

app.post('/api/ask', async (req, res, next) => {
  try {
    const { id, question } = req.body || {};
    const bill = bills.get(id);
    if (!bill) throw new AppError('Bill not found. Please upload it again.', 'NO_BILL', 404);
    if (!question || !question.trim()) throw new AppError('Please type a question.', 'NO_QUESTION', 400);
    const qid = findStandardId(question);
    if (qid) return res.json({ answer: answerQuestion(qid, bill), source: 'calculated' });
    // Free-form question: one small text-only call (no image), grounded with pre-computed facts.
    const answer = await callGemini({ prompt: chatPrompt(question.slice(0, 500), bill, allFacts(bill)), json: false, thinking: 0 });
    res.json({ answer, source: 'ai' });
  } catch (e) { next(e); }
});

let batchRunning = false;
app.post('/api/batch', async (req, res, next) => {
  if (batchRunning) return res.status(409).json({ error: 'A batch run is already in progress.' });
  batchRunning = true;
  const logs = [];
  try {
    const result = await runBatch({
      billsDir: process.env.BILLS_DIR || 'data/test/bills',
      csvDir: process.env.CSV_DIR || 'data/test/csv',
      outDir: process.env.OUTPUT_DIR || '../output',
      log: (m) => { logs.push(m); console.log(m); },
    });
    res.json({ ...result, logs });
  } catch (e) { next(e); } finally { batchRunning = false; }
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: `Upload problem: ${err.message}` });
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Something went wrong.', code: err.code });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Bill Translator running at http://localhost:${port}`));
