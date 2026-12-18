# 6 FIELD LOT LENS 2.1.0 — Windows setup and release guide

This is the revised source project, not a signed Windows installer. Use an isolated copy and test with authorized non-production accounts before distributing it. No cloud migration or production release was applied while creating this ZIP.

## What changed

- Existing enrollment verification, OCR, extraction and reports remain in place.
- RTHC email/password login now requires an active `lotlens_user_access` entry. The main process validates the identity and role before local file operations; cloud APIs independently validate every request. Remember Me uses Electron safeStorage; there is no stored password. Without Remember Me, the session is held in memory.
- The selector displays the actual employee name, profile, role, installed version and update state. Profile controls are also available within the two document workspaces. Login and selector/administration support light/dark appearance; original module styling is retained.
- `SUPER_ADMIN` sees Release Manager (signed ZIP, upload progress, release history, HO access management, device version distribution, activity logs); `HO` sees the normal application and updates only.
- Release ZIP validation checks expected filenames, size and hashes, Ed25519 signature, and Windows Authenticode certificate thumbprint. Upload uses the TUS protocol with 6 MiB chunks, retries and current-session offset recovery. The cloud independently verifies signed metadata and streams artifact hashes before publishing a newer release in an atomic database transaction. Files cannot be overwritten through the scoped client policy.
- The updater checks on sign-in and approximately every 15 minutes while open, downloads a full installer through a private signed URL, checks size and SHA-512, validates the pinned Windows signer, then asks for installation. The existing app ID and installer identity are preserved. No automatic downgrade or automatic rollback. Installer launch/relaunch still requires actual Windows testing.

## 1. Prepare project on Windows

Extract the ZIP to a new directory; keep your previous source and installed software as a backup. Open one PowerShell window in the directory containing `package.json`.

```powershell
node --version
npm --version
npm ci
Copy-Item .env.example .env
notepad .env
```

Use Node.js 22 or newer. Set `VITE_SUPABASE_ANON_KEY` to your RTHC publishable/legacy anon key. Never use the service-role key. The project URL is already filled in. Leave signing fields empty until step 4; login and profile may be tested without signing, but publishing/installing is intentionally blocked. Set `VITE_RTHC_RESET_URL` only to an existing approved HTTPS password recovery page configured in Supabase redirect allowlists. If you have no such page, users are directed to the system administrator rather than an invalid desktop reset route.

## 2. Prepare existing Supabase project (one time)

Open RTHC project SQL Editor:
https://supabase.com/dashboard/project/gnpsoecwffuvovqhbgfh/sql/new

The previously created `public.lotlens_user_access`, `public.lotlens_software_releases`, and `lotlens-releases` private bucket must already exist. Review and run **only** the supplied migration in `supabase/migrations/20261217063000_lotlens_secure_release_workflow.sql` once. Do not blindly run `db push` against a project with unrelated migration history. If using SQL Editor, record the application of this migration with your normal project migration tracking process.

Copy the migration to clipboard if useful:

```powershell
Get-Content -Raw .\supabase\migrations\20261217063000_lotlens_secure_release_workflow.sql | Set-Clipboard
```

Paste into SQL Editor, review, and run. The migration adds signed metadata, isolated device/activity tables, a scoped upload-only storage policy and service-only RPCs. Existing RTHC roles and user records are not changed. Verify the RTHC project storage upload limits allow your actual installer size.

Bootstrap one authorized administrator with an existing active RTHC account. Replace the example address with the registered email; do not use a test account as a production admin:

```sql
insert into public.lotlens_user_access(auth_user_id, role, is_active)
select a.id, 'SUPER_ADMIN', true
from auth.users a join public.users u on u.auth_user_id=a.id
where lower(a.email)=lower('YOUR_REGISTERED_EMAIL') and upper(u.status)='ACTIVE'
on conflict(auth_user_id) do update set role='SUPER_ADMIN',is_active=true;
```

Confirm exactly one intended row was assigned:

```sql
select u.name,u.email,a.role,a.is_active
from public.lotlens_user_access a join public.users u on u.auth_user_id=a.auth_user_id;
```

Additional SUPER_ADMIN assignments require a separately privileged SQL operation. The desktop UI only grants or disables HO, and cannot disable a Superadmin. Existing RTHC permissions are independent: an HO assignment does not grant or remove pre-existing RTHC access. Audit existing RTHC policies and cross-application APIs before treating a shared-auth account as strictly HO-only. In particular, the previously observed anonymous profile lookup and self-profile update policy should be reviewed by the RTHC owner; this migration does not alter them.

## 3. Test authentication first

```powershell
npm run test:release
npm run start
```

Login with your real assigned administrator email/password. Verify the greeting and profile data. The release manager appears for SUPER_ADMIN; if cloud functions have not been deployed yet, release requests will fail and the rest of the app can still be tested after authentication. The software requires internet for initial login and ongoing authorization checks; it is not a fully offline licensed application.

## 4. Set up release signing (one time)

Two different trust mechanisms are required:

1. Ed25519 signing key for release metadata. Generate once outside the project and keep the private key secret and backed up securely. Example (choose a secure folder and restrict Windows ACLs to the authorized signer):

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\LotLensSigning" | Out-Null
node scripts/generate-release-key.mjs "$env:USERPROFILE\LotLensSigning\lotlens.release-private"
```

Copy the printed PUBLIC key into `VITE_LOTLENS_RELEASE_PUBLIC_KEY` in `.env`. Set the developer-only key path in your environment:

```powershell
$env:LOTLENS_RELEASE_PRIVATE_KEY_PATH = "$env:USERPROFILE\LotLensSigning\lotlens.release-private"
```

2. A trusted Windows Authenticode code-signing certificate or compatible enterprise signing service. Obtain and configure it through your organization's authorized certificate process and Electron Builder. For supported PFX-based signing, `CSC_LINK` and `CSC_KEY_PASSWORD` may be set securely in the developer environment; certificate hardware or cloud signing services need their documented configuration. Do not put the PFX or password into source control. Set `VITE_LOTLENS_PUBLISHER_THUMBPRINT` to the 40-character thumbprint of the signing certificate. Use the same trusted publisher throughout upgrades; certificate rotation requires a separately validated transition build. Do not disable signature checks.

## 5. Deploy backend functions (one time)

Run the following after reviewing the migration and setting up the public signing key. These commands deploy only the two Lot Lens functions and set only the new public-key secret. No production release is created.

```powershell
npx supabase login
npx supabase secrets set LOTLENS_RELEASE_PUBLIC_KEY="PASTE_PRINTED_PUBLIC_KEY_HERE" --project-ref gnpsoecwffuvovqhbgfh
npx supabase functions deploy lotlens-admin --project-ref gnpsoecwffuvovqhbgfh
npx supabase functions deploy lotlens-update-check --project-ref gnpsoecwffuvovqhbgfh
```

Use your existing authorized Supabase CLI session. The service-role key is read from the hosted Edge runtime; never bundle it into Electron. Both functions validate bearer tokens with Supabase Auth, then check the application-specific role. The Edge gateway must also be configured compatibly with your project's JWT signing mode. Do not weaken function authorization to work around deployment errors.

After deploying, verify the admin history page opens and HO cannot access it even if an API call is attempted. The Edge validation streams installer bytes and can fail if the installer exceeds the cloud time/resource limits. In that case use a trusted dedicated validation worker before publication rather than skipping validation. Upload attempts may leave unreferenced staging artifacts; only a trusted administrator should clean up unreferenced objects after checking release rows.

## 6. Build first updater-enabled installer

After the `.env` public keys and certificate are configured:

```powershell
npm run test:release
npm run release
```

Outputs in `release/`:

- `Enrolment-Letter-Verifier-Setup-2.1.0.exe`
- `6FieldLotLens-2.1.0-release.zip`

The script signs release metadata only after validating the signed installer; it never publishes. If the certificate is not available or invalid, the command fails rather than packaging an unsigned installer for updates. The build may require Windows signing tools, internet access for dependencies, and your existing Electron Builder certificate configuration. The release ZIP is intentionally not Git-tracked.

Install the updater-enabled installer once on a test Windows computer. Use the same installation scope as the previous software. Existing installations without this updater cannot receive their first update automatically. Preserve the original app ID, product identity and userData location. The original NSIS configuration had oneClick/perMachine as strings and an incompatible directory option; those settings are normalized to per-user one-click installation. Verify compatibility with the originally installed version in your environment before distribution.

## 7. Test an actual update using two packaged versions

With 2.1.0 installed on an authorized test computer and a test environment/release target configured, make a harmless visible change to a source file. Increment to 2.1.1, then build:

```powershell
npm version patch --no-git-tag-version
npm run release
```

Open the existing updater-enabled 2.1.0 app as SUPER_ADMIN. Open Release Manager, drop `6FieldLotLens-2.1.1-release.zip`, add notes and publish after approval. Use a controlled test target: this implementation has one stable feed, so publishing to the live RTHC project will expose the new version to all assigned employees. Do not publish a test release to the live project unless all affected users have been explicitly authorized to receive it.

On a second computer with active HO access, sign in and check for updates. The update state should show 2.1.1; click Update Now, wait for actual transfer and signature verification, then Restart & Install and confirm. Verify the installer launches, the new app relaunches, previous reports and settings remain, and the new version appears. If a release is withdrawn, clients re-check before install and never intentionally downgrade. There is no automatic rollback; retain the old artifacts and use a corrected higher version for normal recovery.

## 8. Future workflow

Make changes → increment package version → `npm run release` → drop the generated ZIP in the installed Superadmin application → validate → publish → employees check and update.

No local PC hosts the update feed. Supabase stores the release and serves authorized downloads. The developer computer is only used to build/sign and upload packages.

## Limits and verification status

- Actual packaged Windows installation, Windows signer verification, relaunch, private storage TUS behavior, Edge deployment, cloud permissions/RLS integration, and full end-to-end release testing have not been executed in the Linux authoring environment.
- The updater uses a custom authenticated, verified full NSIS installer transport. `electron-updater` is retained in the dependency list, but its generic provider is not used at runtime because the private storage feed returns expiring artifact URLs; differential downloads are not implemented in this revision. The builder generic provider is only used to generate `latest.yml` and blockmap metadata; it is not a public update endpoint.
- Signed ZIPs are for a single stable Windows x64 feed; no beta channels, long-running resumability across restarts, automatic rollback, or guaranteed silent installation. UAC can still appear depending on Windows permissions. In-session chunk retry is implemented, not persistent cross-session upload recovery.
- The original project had additional Vitest and Playwright tests, some requiring real PDF fixtures omitted from the archive. The fresh dependency install could not complete here; do not treat older test reports as current results. Use synthetic student files for testing.
- Device analytics reflect client-reported version/check-in status, not independently verified installations. No telemetry of student documents is collected. Only authorized release administrators can retrieve the device and activity records.
- Keep the GitHub repository private. Never upload `.env`, signing keys, certificate files, production installers or real student records.
