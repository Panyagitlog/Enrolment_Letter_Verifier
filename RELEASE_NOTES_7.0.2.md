# 6 Field Lot Lens — Release Notes v7.0.2

**Developer:** Pranav Phalke  
**Product:** 6 Field Lot Lens / Enrolment Letter Verifier  
**Release type:** Client deployment fix

## Client-PC fixes

- Fixed the packaged ExcelJS dependency tree so extraction and Excel report generation work from the EXE alone.
- Added `call-bind-apply-helpers` to the production dependency graph and nested runtime path required by `dunder-proto`.
- Retained the signed-release metadata and automatic update verification flow.
- No separate `node_modules`, dependency folder or manual runtime installation is required on the client PC.
- Reuses the existing RTHC Supabase project and authorization flow.

## Release contents

- Select the versioned `Enrolment-Letter-Verifier-Setup-7.0.2.exe`.
- Keep the matching `.release.json` file beside the EXE.
- Install the EXE on the client PC; do not copy `node_modules` or the development workspace.
