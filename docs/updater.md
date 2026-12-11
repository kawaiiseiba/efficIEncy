# Tauri updater setup

The desktop app checks the latest GitHub Release at startup. When a newer signed
version is available, it asks whether to install now or later. Choosing **Update
now** downloads and installs the update, then restarts the app. Choosing
**Later** leaves a floating update reminder in the app. Release history appears
under **What’s new** and is loaded from the repository's public GitHub Releases.
The release workflow generates GitHub release notes from commits when a
semantic-version tag is pushed.

## One-time GitHub setup

1. Open the repository's **Settings → Secrets and variables → Actions**.
2. Add a repository secret named `TAURI_SIGNING_PRIVATE_KEY` containing the
   contents of the local `.tauri-updater.key` file. That private key is ignored
   by Git and must never be committed or shared publicly.
3. This key was generated without a password, so do not set a
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secret.
4. In **Settings → Actions → General → Workflow permissions**, allow the
   `GITHUB_TOKEN` to have read and write permissions, so the release workflow
   can create GitHub Releases and upload installer assets.

To copy the key into the clipboard from PowerShell while in the project folder,
run `Get-Content .\.tauri-updater.key -Raw | Set-Clipboard`, then paste it
directly into the GitHub secret form. Keep a secure backup of the key; losing
it prevents future updates from being signed for existing installations.

## Publishing a release

1. Update `version`, the product name, and window title in
   `src-tauri/tauri.conf.json` to the next semantic version.
2. Commit and push the release changes to `main`. Tauri's configured
   `beforeBuildCommand` runs `npm run build:tauri`, which uses
   `vite.tauri.config.ts` to create the static SPA in `dist/client`. The regular
   `vite.config.ts` stays on the web/Nitro build configuration; do not toggle it
   manually or run a separate local build just for the release.
3. Create and push a matching tag, for example:

   ```powershell
   git tag 0.1.6
   git push origin 0.1.6
   ```

The tag starts GitHub Actions, which builds the Windows NSIS installer and
updater artifacts, signs them using the repository secret, and attaches the
generated `latest.json` to the GitHub Release. Check that the workflow finishes
successfully and that the release contains the installer, signature, and
`latest.json`. The app's configured updater endpoint reads that manifest.

## Existing installations

The previously published installer was built before updater support and does
not contain the updater's public key. Existing users need to manually install
the first updater-enabled release (`0.1.4`) once. Installations of `0.1.4` and
later can update automatically.
