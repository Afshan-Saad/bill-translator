// Level 1: one AI vision call per bill image, cached on disk so each bill is only paid for once.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { callGemini, getModelName, AppError } from './llm.js';
import { EXTRACTION_PROMPT } from './prompts.js';
import { normalize } from './normalize.js';

const CACHE_DIR = path.resolve('cache');
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

export function mimeFromName(name) {
  return MIME[path.extname(name).toLowerCase()] || null;
}

export async function extractBill(buffer, mimeType, billId = '') {
  if (!buffer || buffer.length < 1000) throw new AppError('The image is empty or too small to read.', 'BAD_IMAGE', 400);
  if (!Object.values(MIME).includes(mimeType)) throw new AppError('Please upload a PNG, JPG or WEBP image.', 'BAD_IMAGE', 400);

  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  const cacheFile = path.join(CACHE_DIR, `${getModelName()}_${hash}.json`);
  let raw;
  if (fs.existsSync(cacheFile)) {
    raw = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  } else {
    raw = await callGemini({ prompt: EXTRACTION_PROMPT, image: buffer, mimeType });
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(raw, null, 2));
  }
  const result = normalize(raw, billId);
  const l1 = result.level1;
  if (!l1.payable_within_due_date && !l1.units_consumed && !l1.bill_month && !l1.current_bill) {
    fs.rmSync(cacheFile, { force: true });
    throw new AppError('This image could not be read as an electricity bill. Try a clearer, straighter photo.', 'UNREADABLE', 422);
  }
  return result;
}
