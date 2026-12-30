# The desktop app

Hyperpolymath in its own window, for Mac, Windows and Linux. It is a small [Tauri](https://tauri.app) shell around the website, so it is always up to date and there is nothing to sync. Links to other sites, and connecting Google, open in your normal browser.

**Get it:** [v4.hyperpolymath.com/download](https://v4.hyperpolymath.com/download)

## Build it

You need [Rust](https://rustup.rs) and [Tauri's system libraries](https://v2.tauri.app/start/prerequisites/).

```bash
cd desktop
cargo test
npx @tauri-apps/cli@2 build
```

Running your own copy of the site? Point the app at it:

```bash
HYPERPOLYMATH_URL=https://your-app.example.com npx @tauri-apps/cli@2 build
```

## Release it

1. Raise `version` in `Cargo.toml`.
2. Run the **Desktop app** workflow on `main`. It builds all three and publishes a release. The download page always links to the latest one.

The Mac and Windows apps aren't signed by Apple or Microsoft yet, so both systems ask once before opening them. Signing needs paid certificates: an Apple Developer account and a Windows code signing certificate. Tauri reads them from [environment variables](https://v2.tauri.app/distribute/sign/macos/) when they are there.
