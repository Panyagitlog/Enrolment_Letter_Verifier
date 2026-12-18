# 6 Field Lot Lens — Mint / EXE release manager (v4)

## Start here

This is the complete corrected source based on the supplied current project (`6filedlotlens.zip`, package version 2.1.0). The archive omitted `electron/` and `build/`; the Electron base was restored from your earlier 2.1.0 source, and the new release code and brand assets have been integrated. The source version is 2.1.1; choose a higher version than the real installed version when building. The existing app ID and installer filename convention are intentionally retained to preserve installation identity.

### One-time developer setup
1. Back up your existing project and extract this source ZIP into a new folder. Do not overwrite your only working copy.
2. Copy your existing `.env` from the old project to the new source root. Keep the Supabase public URL and anon/public client key. Do not copy a service-role key or old private signing key.
3. Use one PowerShell window in the new source folder. Run `npm ci` and `.\Build-Update.cmd` (or double-click Build-Update.cmd). The builder creates a fresh Ed25519 signing key at `%LOCALAPPDATA%\LotLensDeveloper\v4\release-private.pem`, outside the source. It prints only the public key. Securely back up the private key; never include it in a source ZIP, Git repository, or employee installation.
4. In the existing Supabase project `gnpsoecwffuvovqhbgfh`, open Edge Functions → Secrets. Add **only** `LOTLENS_RELEASE_PUBLIC_KEY_V4` using the public key printed by the builder. Do not change any RTHC secrets. The deployed v4 APIs require this new value and will reject publishing until it matches.
5. Use a legitimate Windows code-signing certificate/service. The builder checks the authorized publisher thumbprint and refuses an unsigned or untrusted EXE. A production certificate is not supplied by this source ZIP. For an organization-managed test certificate, trust must be set up explicitly on the test PCs by IT.
6. Choose a version (e.g. 2.5.1 if your actual installed version is 2.5.0). Complete the build. `release/` contains `Enrolment-Letter-Verifier-Setup-<version>.exe` and its automatically created `<installer>.release.json`. The JSON is detached signed metadata; keep it beside the EXE on the developer computer. Employees never select it, and it is not uploaded as a storage object.

### Install a new baseline once
Because this source uses a replacement key and installer-only metadata, previously installed clients cannot automatically trust it. Install a baseline EXE made with the new builder on the authorized employee test PC. Retain the same signing key and certificate for subsequent releases. For a production rollout, validate the baseline on a test PC first.

### Future releases
1. Change source and double-click `Build-Update.cmd`. Select a version greater than the installed and published versions.
2. Open Lot Lens as SUPER_ADMIN (`npm run start` is suitable on the developer computer).
3. Open Software Release Manager → Select EXE. Choose just the generated `.exe`. The adjacent metadata is read automatically and the local Authenticode publisher, signature, hash, and cloud version are checked.
4. Enter notes, click Publish Update and confirm the native dialog. Only the installer object is uploaded. The server checks the cryptographic envelope, object size, and SHA-512 before committing the release record and audit log.
5. On an installed, authenticated HO client, the application checks at sign-in and every five minutes while running. At the idle application selector, it downloads, verifies and attempts silent NSIS installation and restart automatically. Active workspaces, dirty results, unauthorized accounts, older versions and invalid signatures block the operation. Windows policy, UAC, certificate trust and IT restrictions still apply. If automatic installation fails, use the on-screen check/update controls and review errors. The app must be running and signed in; this is not an OS-wide service.

### Live cloud scope
The two Lot Lens functions (`lotlens-admin`, `lotlens-update-check`) were redeployed; only the Lot Lens release constraints, scoped upload policy and publish RPC were changed. No existing RTHC tables, user records, passwords or other functions were modified. The release bucket is private and RLS remains enabled. No live release was published. The new public key secret is still required. Do not run historical migrations again against the live project.

### Verification / limitations
- 24/24 Node release tests passed, including one-object publication with simulated cloud and publisher verification.
- JavaScript syntax and JSX/TypeScript parse checks passed.
- No real Windows EXE was built in the Linux environment, no Windows Authenticode verification was exercised against a real signed installer, and no live authenticated upload, installation or UI rendering was performed. The full dependency installation and Vite build must be verified locally.
- The `2.1.1` source version is an initial example; the builder can choose the real next version. The archive excludes stale `dist/`, `node_modules/`, old signing keys and private `.env`.
- `docs/SETUP_V2_1.md` and other v2.1 guides are historical; follow this document for v4.
