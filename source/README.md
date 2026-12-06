# Bill Translator

**Author:** Afshan

Bill Translator accepts an electricity bill image from K-Electric, LESCO, or IESCO and extracts its Level 1 details, provides a readable explanation, and answers Level 2 questions. The application can also write the results to `output/level1.csv` and `output/level2.csv`.

## Requirements

- **Node.js:** 24 (tested with Node.js 24)
- **Gemini API key:** Obtain a free key from [Google AI Studio](https://aistudio.google.com/apikey)
- **Dependencies:** Exact package versions are locked in `package-lock.json`:
  - `express` 4.21.2
  - `multer` 2.0.2
  - `csv-parse` 5.6.0
  - `csv-stringify` 6.5.2

Check the installed Node.js version with:

```bash
node -v
```

## Initial Setup

From the project root:

```bash
cd source
npm install
```

Create the environment file:

```bash
# macOS/Linux
cp .env.example .env

# Windows
copy .env.example .env
```

Open `.env` and replace `your-api-key-here` with your Gemini API key.

Place the 10 test bill images in `source/data/test/bills/`, for example `KESC_0002.png`. The template CSV files are already available in `source/data/test/csv/`.

## Running the Web Application

Start the server:

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000), then:

1. Upload a bill image and confirm that it is displayed correctly.
2. Select **Read this bill** to view the extracted summary, charge and tax tables, and usage-history chart.
3. Choose a suggested question or enter a custom question.
4. Select **Generate CSV files** to create both output CSV files.

## Demo
GOOGLE DRIVE URL: https://drive.google.com/file/d/1BPrbTx8jCS-tvL0clQNIvSUyBSjwFxtA/view?usp=drive_link


## Batch CSV Generation

Use the default test directories:

```bash
npm run batch
```

Use custom bill, template, and output directories:

```bash
node src/batch.js --bills data/test/bills --csv data/test/csv --out ../output
```

Generated files are written as:

- `../output/level1.csv` — 10 rows
- `../output/level2.csv` — 120 rows

The template defines the row order and the `bill_id`, `question_id`, and `question` columns. If processing a bill fails, the row still receives a valid all-null JSON object or an explanatory answer, ensuring that no cell is left empty.

## Offline Tests

The test suite does not require an API key:

```bash
npm test
```

## Implementation Overview

| Processing step | Implementation | API cost |
|---|---|---|
| Convert an image into Level 1 JSON and usage/payment history | One Gemini vision call per bill through `src/extract.js`; prompt defined in `src/prompts.js` | Approximately one call per bill |
| Normalize numbers, convert `CR` values to negatives, standardize dates and type names, remove zero-value lines, and omit personal data | Plain code in `src/normalize.js` | No API usage |
| Answer 12 standard questions covering averages, trends, surcharges, and estimates | Plain code in `src/answers.js` for exact arithmetic | No API usage |
| Answer custom questions entered in the app | One small text-only Gemini call using extracted JSON and precomputed facts | Low |

### Design Decisions

- **Caching:** Model output for each image is saved in `cache/` using an image hash as the key. Reprocessing a batch or uploading the same bill again therefore avoids another API call.
- **Targeted AI use:** Gemini handles the difficult task of reading tilted, Urdu, or grey-boxed bill images. All arithmetic is calculated by application code rather than the model.
- **Error handling:** Clear messages are shown for missing or invalid API keys, unreadable images, unsupported file types, files larger than 10 MB, and model or network failures. Rate-limit responses are retried automatically.
- **Provider detection:** The provider is derived from the file name (`KESC` → `KE`). This is more reliable than identifying the provider from its logo.

## Known Limitations

- Extraction accuracy depends on image quality. Blurry or tilted phone photos, particularly LESCO bills, may misread digits and produce `null` or incorrect values.
- LESCO/IESCO bills may contain only summary lines. These are interpreted as follows:
  - `Total Electricity Charges` → `energy`
  - `Subsidies` → `subsidy`
  - `Net Electricity Charges` → `total_charges`
  - A single `Taxes` figure → `taxes: []` plus `total_taxes`
  - `Total FPA` → `fpa`

  This mapping is an interpretation of the applicable rules.
- K-Electric bills include only three months of payment history. The "paying every bill" and "set aside each month" answers explicitly account for this limitation and use estimates.
- In this project, "Last 12 months" refers to the 12 months of bill history before the current bill month. The answers state this distinction.
- Gemini's free tier may enforce rate limits. The batch processor processes bills sequentially and retries automatically.

## AI and External Service Usage

- **Models and APIs:** Google Gemini API, model `gemini-2.5-flash` for both image extraction and free-form text questions. The model is configurable through `MODEL_NAME`.
- **OCR libraries:** None. Gemini reads the image directly.
- **Other services:** None. The solution does not use prebuilt invoice or receipt extraction services.
- **AI coding assistants:** Claude by Anthropic, including Claude Opus 5.5 through the Claude app.
- **AI API prompts:** Stored in `src/prompts.js` as `EXTRACTION_PROMPT` and `chatPrompt`.
- **LLM trajectory and coding-agent prompts:** See `../docs/trajectory.md`.
