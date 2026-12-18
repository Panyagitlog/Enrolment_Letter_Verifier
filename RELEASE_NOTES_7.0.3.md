# 6 Field Lot Lens — Release Notes v7.0.3

**Developer:** Pranav Phalke  
**Release type:** Critical client deployment and packaging fix

## Critical client fix

- Removed ExcelJS from the Electron main-process startup path.
- Bundled the verification and extraction Excel report builders as self-contained CommonJS Node features.
- ExcelJS transitive dependencies are no longer resolved dynamically from the installed `node_modules` tree.
- The client installer works without copying `node_modules` or any dependency folder.
- Preserved signed release metadata, SHA-512 checks, Ed25519 metadata verification and Authenticode publisher verification.

## Release Manager

- Release Manager refreshes the active Supabase session before publish operations.
- Installer and `.release.json` can be selected separately.
- Release staging uses the selected installer’s drive when possible.
- Large installer uploads use the configured Supabase Storage limit and resumable upload flow.

## Existing functionality preserved

- Enrollment Lot Checker
- Enrollment Data Extraction
- Bulk Mail Distribution with Enrollment, JAIN Certificates and Stipend Payslips workspaces
- Dark-mode UI and same-window Bulk Mail integration
- Software update download/install progress popup
