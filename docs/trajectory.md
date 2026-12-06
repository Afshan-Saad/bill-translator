# LLM trajectory and prompts

## 1. Coding agent (Claude, Claude Opus 5.5)
Initial prompt I gave the coding assistant (with the challenge brief, level1.csv, level2.csv and the 5 training bills attached):

> I need to build an AI-powered app that reads an electricity bill, pulls out its details and explains them in plain language. I am a beginner, give me each information step by step. Use tokens where necessary do not consume too much tokens. I want to create an application in a cheap way. I need to build web app that takes bill by uploading. (JavaScript or Typescript). All the required documents are attached like Bills and CSV.

What the assistant did:
1. Chose Node.js 22 + Express + plain HTML/JS, and the free Gemini API (gemini-2.5-flash).
2. Designed one vision call per bill that returns Level 1 JSON plus extra data (history, late-payment table, FPA month, net-metering evidence), with disk caching.
3. Wrote the 12 Level 2 answers as deterministic code instead of AI calls (exact math, zero cost).
4. Tested the answer logic offline with a hand-typed sample of training bill KESC_0008 and compared it with the sample answers in the brief (e.g. July 2025 = 239 units).
5. Changed the Q10 forecast from a pure linear trend to an average of trend, 12-month average and same month last year, because a straight line misreads seasonal usage.

<!-- Add your own later prompts/changes below, and export the full chat from the Claude app. -->

## 2. AI API prompts used by the app
See `source/src/prompts.js`: `EXTRACTION_PROMPT` (bill image → JSON) and `chatPrompt` (free-form questions).
