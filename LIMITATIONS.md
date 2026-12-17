# Limitations

Developed by Pranav Phalke. These limitations apply to version 2.0.0.

## Verification scope

- The app compares extracted text with your master list. It does not verify that a letter is genuine, issued by an authority, or unaltered. Results must not be presented as official validation.
- Accuracy depends on the layout of the letter. Letters with a different label wording, unusual table layouts, or labels that wrap across several lines may need manual review. Only the label variants listed in `src/features/verification/fields.js` are recognised.
- The student name is matched after whitespace and case normalisation only. Spelling differences, initials, or transliteration variants are reported as mismatches, not matched.
- Enrolment numbers are never fuzzily accepted. Look-alike characters (such as `O`/`0`, `I`/`1`) are flagged as ambiguous for a human to decide.
- Date parsing flags day/month ambiguity (for example `05/03/2025`) using the DD/MM or MM/DD setting. Dates are not compared across calendars or time zones.
- OCR suggestions for dates and digits are shown in the review drawer but are not applied automatically.

## OCR

- OCR uses Tesseract.js with English data only. Non-English labels or text are not recognised.
- OCR is slower than the text layer: roughly 5–10 seconds per scanned page on the development machine (see TEST_REPORT.md). Very large batches of scans will take a long time.
- Heavily degraded, low-resolution, skewed beyond about 10 degrees, or handwritten scans may fail or be read with low confidence. Low-confidence values go to *OCR review*.
- Only the first pages up to the configured limit are OCR-processed.

## Files and formats

- Supported inputs: PDF (searchable or image-only), Excel `.xlsx`, `.xls`, `.xlsm`, and CSV.
- Password-protected PDFs are reported as unreadable; the app does not attempt to unlock them.
- Files over 150 MB (PDF) or 60 MB (Excel) are refused.
- Excel date cells that are stored as text in a non-standard format may not be parsed.
- Source PDFs are copied, never modified. Output copies are not digitally signed.

## Platform and packaging

- The application is designed for Windows 10/11 x64. Development and tests were run on Linux (see TEST_REPORT.md); the app has not been run on Windows in this build.
- **NSIS installer:** building the installer on Linux requires Wine. In the build environment used for this release, the NSIS step failed with "wine is required", so no installer was produced. The portable executable built successfully. The installer can be built on Windows with `npm run dist:win`.
- The packaged executable is unsigned. Windows SmartScreen may warn on first run. Code signing is not configured (`signAndEditExecutable` is false).
- The application icon is a generated placeholder (`build/icon.png`). Replace it with a branded 512×512 PNG before distribution.
- Electron's Chromium sandbox could not be exercised as root in the test container; the end-to-end test used `--no-sandbox` for that run only. The packaged app keeps the renderer sandbox enabled.
- The portable executable is not code-signed and was not executed on a Windows machine in this environment.

## Data handling

- Results, settings and logs are stored locally in the user data folder. Aadhaar numbers are masked in logs and reports unless masking is turned off in Settings.
- Clearing the workspace removes results from memory but does not securely erase files written to the output folder.
- There is no audit trail beyond the saved reports and the on-screen history of the current session.

## Not included

- No database, multi-user access, network sync, or cloud storage.
- No batch history page or dashboard: the Results & Reports page covers reporting for the current session.
