# 6 Field Lot Lens — Release Notes v7.0.1

Developer: Pranav Phalke  
Product: 6 Field Lot Lens / Enrolment Letter Verifier  
Release type: Feature, integration, reliability and update experience release

## New applications

### 1. Enrollment Data Extraction

- Extracts six fields from enrolment-letter PDFs.
- Exports the extracted values to an Excel workbook.
- Supports searchable and scanned PDFs through the existing local processing workflow.

### 2. Bulk Mail Distribution

- Added inside the existing application window; no separate tab or window is required.
- Uses the existing RTHC Supabase project and authenticated session.
- Includes three mail workspaces:
  - Enrollment Letters
  - JAIN University Certificates
  - Stipend Payslips
- Uses the existing RTHC endpoints, storage buckets and authorization rules.
- Added dark-mode styling to match the 6 Field Lot Lens application.

## Excel issue resolved

- Fixed the ExcelJS module compatibility issue that caused `Workbook` to be undefined.
- Verification Excel reports and PDF-to-Excel extraction reports now create workbooks successfully.
- Excel output retains the existing masking and privacy behavior.

## Update experience

- Added a progress popup for software updates.
- Downloading shows percentage, transferred size, total size and download speed.
- Installing shows a dedicated installation progress state before restart.
- Automatic installation from the verified update flow is working and restarts the application successfully.
- Build staging uses the D: drive to avoid failures caused by a full C: drive.
- Existing signed installers can be finalized with their missing `.release.json` metadata.

## Build and publishing

1. Free sufficient space on the C: drive and keep the D: drive available.
2. Run [Build-Update.cmd](./Build-Update.cmd).
3. Select the versioned installer only:
   `release/Enrolment-Letter-Verifier-Setup-7.0.1.exe`
4. Keep the matching file beside it:
   `Enrolment-Letter-Verifier-Setup-7.0.1.exe.release.json`
5. In Release Manager, select only the `.exe`; do not select the `.json`, `.blockmap`, `latest.yml` or unpacked `DMCFS Desktop.exe`.

If Electron Builder reports a symbolic-link privilege error, enable Windows Developer Mode or run the build terminal with Administrator privileges.

## Database and security scope

- No Supabase database schema, migration, function, bucket or RLS changes were introduced for this release.
- The existing RTHC public client configuration is reused.
- Release metadata is signed with the existing Lot Lens release key.
- Windows public publisher trust still requires a trusted OV/EV code-signing certificate; the internal test certificate is trusted only on managed machines where it has been installed.

## Client-PC fixes

- Updater verification accepts the pinned internal publisher certificate on managed client PCs while still checking the signed installer hash and release metadata.
- Added the missing `call-bind-apply-helpers` runtime dependency to the packaged production graph and nested runtime path so ExcelJS extraction works after installation.
- Release Manager staging now uses the selected installer’s D: drive when possible, avoiding C: drive `ENOSPC` failures.
