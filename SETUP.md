# Karaoke Desk — Quick Setup & Usage Guide

## First-Time Setup on the DJ's Windows Laptop

1. Run the packaged **Karaoke Desk DJ** installer (or portable `.exe` from `dj-desktop/release/`).
2. Open **Settings**:
   - **Cloudflare Live App URL** is pre-filled automatically.
   - Paste your **DJ Passkey** and click **Save Settings** (stored encrypted on Windows via DPAPI).
   - Pick a **Virtual DJ Watched Requests Folder** (e.g. `D:\Karaoke\_New Requests`) and pin that folder in Virtual DJ's sidebar.
3. Open **Library & Scan**:
   - Click **Add Folder** and pick his karaoke folders (`.zip`, `.mp3`+`.cdg` pairs, `.mp4`/`.mkv`/`.webm`).
   - Click **Scan Now**, then **Publish Songbook Live** (updates the live guest songbook in ~1 second!).
4. Open **QR & Gig Controls**:
   - Click **Print Table Card** or **Download PNG** to get his permanent QR code.
   - Toggle **Accepting Guest Requests** or **Require Gig PIN** whenever needed during a gig.

## Optional: Local Sourcing Hook (e.g. `yt-dlp`)

In **Settings → Configurable Local Sourcing Command Template**, you can configure any local CLI tool to save tracks straight into the Virtual DJ Watched Requests Folder. The default template targets `yt-dlp`:

```text
yt-dlp -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]" -o "{outputDir}/{safeName}.%(ext)s" "{url}"
```

To install `yt-dlp` on Windows:

```powershell
winget install yt-dlp.yt-dlp
```

*(Note: Always ensure sourced karaoke tracks comply with platform Terms of Service and commercial venue licensing rules. The Sourcing Drawer also provides direct one-click lookup links to commercial single-track karaoke stores like Karaoke Version and Sunfly, plus an **Attach Local File** button.)*

## Redeploying the Cloudflare Backend

From `guest-web/`:

```powershell
cloudflare auth login
cloudflare d1 migrations apply <DATABASE_ID> --dir migrations
cloudflare deploy
```
