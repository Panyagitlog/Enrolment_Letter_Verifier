# 6 Field Lot Lens — Test Report v7.0.3

Date: 2026-12-18  
Developer: Pranav Phalke  
Installer tested: `Enrolment-Letter-Verifier-Setup-7.0.3.exe`

## Build and package verification

| Check | Result | Evidence |
|---|---|---|
| Clean dependency install with `npm ci --legacy-peer-deps` | PASS | 836 packages installed from lockfile |
| Production web/desktop build | PASS | `npm run build` completed |
| Excel report bundle build | PASS | `dist/features/reports/excelReport.cjs` created |
| Extraction report bundle build | PASS | `dist/features/reports/extractionReport.cjs` created |
| Installed `app.asar` contains both report bundles | PASS | Inspected under the installed Program Files `resources/app.asar` |
| Installed extraction bundle generates workbook bytes | PASS | 6,838 bytes generated |
| Installed verification bundle generates workbook bytes | PASS | 11,221 bytes generated |
| Installer Authenticode signature | PASS | `Signature verified` |
| Release metadata version and hash | PASS | Matching 7.0.3 `.release.json` generated |

## Actual installed application test

| Check | Result | Evidence |
|---|---|---|
| Install 7.0.3 installer | PASS | Installer exit code `0` |
| Launch installed executable | PASS | Electron Playwright launch succeeded |
| Main process startup | PASS | No `call-bind-apply-helpers` crash |
| Renderer startup | PASS | URL `app://local/index.html`, title `6 Field Lot Lens` |
| Login gate render | PASS | `Welcome Back` heading detected |

## Automated functional tests

| Area | Result | Evidence |
|---|---|---|
| Excel import/parser | PASS | 8 tests passed |
| Verification Excel report | PASS | 5 issue-report tests passed |
| Excel privacy masking | PASS | 1 test passed |
| Extraction workbook | PASS | 1 test passed |
| Release metadata/security | PASS | 18 tests passed |

## Mandatory workflows not tested in this environment

The following require an authorized live account, real sample documents, or a controlled cloud test account and were NOT TESTED here:

- Enrollment Lot Checker UI PDF verification with live login
- Enrollment exception/PDF/save-output UI workflow
- Searchable PDF extraction through the installed UI
- Scanned PDF extraction through the installed UI
- Opening the generated workbook in Microsoft Excel on the client PC
- Bulk Mail authentication and three workspace navigation with live login
- Mock email workflow through the installed UI
- Live software-update cloud version detection/download/install/restart
- Sending real employee or student emails (intentionally not performed)

No Supabase schema, migration, function, bucket policy or RLS changes were made by this release.
