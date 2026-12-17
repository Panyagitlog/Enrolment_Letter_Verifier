# Test Report — Enrolment Letter Verifier 2.0.0

Developed by Pranav Phalke. All results below were produced by commands run in this build environment (Linux x64 container, Node 22.23.4, Electron 38.8.6). Nothing here is estimated.

## Summary

| Suite | Command | Result |
|---|---|---|
| Unit tests (5 files) | `npx vitest run tests/unit` | 43 passed, 0 failed |
| Integration tests (3 files) | `npx vitest run tests/integration` | 10 passed, 0 failed |
| All vitest tests | `npm test` | 53 passed, 0 failed (8 files) |
| Lint | `npm run lint` | passes, 0 errors, 0 warnings |
| Renderer build | `npm run build` | passes (1,632 modules) |
| End-to-end (Electron UI) | `npm run e2e` under `xvfb-run` | 7 of 7 checks passed |
| Windows portable build | `npx electron-builder --win portable --x64` | produced `Enrolment-Letter-Verifier-Portable-2.0.0.exe` (99.7 MB, PE32 executable) |
| Windows NSIS installer | `npm run dist:win` | **failed** — "wine is required" on Linux; no installer produced |

The portable executable was **not run on Windows** in this environment.

## Environment

- Linux 6.18 x64 container, Node v22.23.4, npm 10.9.9
- Electron 38.8.6, electron-builder 25.1.8, Vite 6.4.5, vitest 2.1.9, Playwright 1.63.0 (Electron driver)
- Test data: fictional master records (`tests/helpers/fictional.mjs`) and the three real sample letters in `tests/fixtures/real/`. Aadhaar numbers are never printed; tests check only the length and last four digits.

## Unit tests (43 passed)

- `aadhaar-dates.test.mjs` (10): Verhoeff checksum valid/invalid; wrong length, letters and leading 0/1 rejected; masking to last four; space/dash normalisation; DMY/ISO/textual date parsing; impossible dates (31/02/2025, 13/13) rejected; two-digit years rejected; 05/03/2025 flagged ambiguous with alternative 2025-05-03; OCR date and digit fixes suggested but not applied.
- `letter-parser.test.mjs` (5): label:value pairs; multi-line student name joined; programme names with punctuation (`Diploma, Data & Analytics`) stop at the next label; values in the next column of a row; absent label leaves the field empty (never guessed).
- `excel-import.test.mjs` (8): header detection below a title row; leading zeros kept in enrolment and Aadhaar columns; heading variants accepted (Enrollment No, Aadhar Card No, Programme Name, Start/Completion Date); missing required column reported and import marked invalid; duplicate enrolment numbers detected with row numbers; blank rows skipped and rows without enrolment number warned; CSV import; no header row raises a clear error.
- `engine-naming.test.mjs` (18): VERIFIED — 0 ERRORS on exact match; MISMATCH FOUND with the field named; blank PDF value never matches (MISSING DATA IN PDF → NOT AVAILABLE); MISSING DATA IN EXCEL; STUDENT NOT FOUND IN EXCEL without guessing; DUPLICATE ENROLMENT NUMBER; DUPLICATE PDF DOCUMENT; low-confidence OCR → OCR REVIEW REQUIRED; manual confirmation resolves it and is recorded separately; INVALID DATA FORMAT for a bad Aadhaar; UNREADABLE PDF and PROCESSING ERROR never verify; completion before commencement flagged; verdict mapping; ENROLMENT_NUMBER_STUDENT NAME naming; REVIEW_REQUIRED fallback; filesystem-invalid characters removed; duplicate names get `_02` suffixes case-insensitively; status-folder organisation on and off.
- `validators.test.mjs` (2): relative output paths and unknown settings rejected; valid settings patch accepted, bad enum rejected.

## Integration tests (10 passed)

- `real-pdfs.test.mjs` (7):
  - Each real letter (DMCFSJU27399, 27400, 27401) read without OCR: enrolment number, student name, Aadhaar length 12 with correct last four, programme name, commencement and expected completion. Three tests, all passed.
  - A master built from the letters' own values verifies all three as MATCH.
  - A changed name in the master produces MISMATCH FOUND with the name field flagged.
  - Identical bytes under two file names flagged as DUPLICATE PDF DOCUMENT.
  - A non-PDF file raises an `unreadable` error.
- `outputs.test.mjs` (1): a verified letter is copied to `DMCFSJU27399_JADHAV MAYURESH SHANTARAM.pdf`; summary PDF and detailed Excel written to `Reports/`; the source file's SHA-256 is unchanged afterwards.
- `scanned-ocr.test.mjs` (2): OCR path on image-only PDFs created from the real letters:
  - DMCFSJU27401 rasterised at 200 dpi, rotated 2°, with noise: enrolment number and Aadhaar last four correct (8.3 s).
  - DMCFSJU27400 rasterised at 300 dpi, clean: enrolment number and student name correct (5.1 s).

## End-to-end (7 of 7 passed)

Run with `npm run e2e` (Electron launched by Playwright under `xvfb-run`). The run used the native-dialog test hooks (`ELV_E2E=1`) with a fictional master CSV and the three real letters.

- preload exposes `window.elv` — PASS
- renderer has no Node integration — PASS
- master CSV imported — PASS
- verification run completed — PASS
- results list shows all three enrolment numbers — PASS
- no unmasked 12-digit Aadhaar on the results page — PASS
- no uncaught renderer errors — PASS

Because the fictional master does not contain the three real students, their results are NOT AVAILABLE/STUDENT NOT FOUND. The e2e test checks the workflow and the masking, not the MATCH outcome.

Note: the container runs as root, and Electron refuses to start without `--no-sandbox` in that case. The e2e run passed `--no-sandbox` only for this test. The app's own `BrowserWindow` keeps `sandbox: true`, `contextIsolation: true` and `nodeIntegration: false`.

## Packaging

- `npm run build` succeeded. `dist/` contains index.html, the JS bundle (600.64 kB) and the PDF.js worker (1,375.84 kB).
- `npx electron-builder --win portable --x64` succeeded. Output: `release/Enrolment-Letter-Verifier-Portable-2.0.0.exe` (PE32, GUI). Its `app.asar` contains `dist/`, `electron/`, `src/`, `package.json` and `node_modules`. Not run on Windows; not code-signed.
- `npm run dist:win` (NSIS + portable) fails on Linux with "wine is required" at the NSIS step. The first attempt also failed on an invalid `${target}` macro in the top-level `artifactName`; that was fixed by naming each target separately. No NSIS installer was produced.

## Known gaps in this test run

- Not tested on Windows; no Windows installer produced.
- No separate browser/UI screenshot review in this report.
- The Dashboard and Batch History pages from the original brief are not implemented in this build.
- Only English OCR is bundled.
