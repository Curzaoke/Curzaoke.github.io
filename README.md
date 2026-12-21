# Karaoke Desk — DJ Companion & Guest Songbook

A two-part karaoke request and library system built for **Virtual DJ** on Windows, powered by a single all-in-one **Cloudflare Worker** (Static Web App + D1 SQLite + KV Songbook):

1. **Guest Web App & Cloudflare Worker (`guest-web/`)**
   - Mobile-first dark songbook hosted free on **Cloudflare Workers** (`*.workers.dev`).
   - Guests scan a permanent QR code on their own mobile data, search the full songbook with instant typo-tolerant search, request missing songs (with live YouTube karaoke search relayed through the DJ's laptop), and track live approval status.
   - Songbook (`catalog.json`) is stored in **Cloudflare KV** (supports 500,000+ songs, instant 1-second publish from the DJ app).
   - Live requests, gig controls, private server-verified Gig PIN, and the YouTube Search Relay run on **Cloudflare D1**.

2. **Windows DJ Companion App (`dj-desktop/`)**
   - **Smart Library Scanner:** Scans `.zip`, deduplicated `.mp3`+`.cdg` pairs, and `.mp4`/`.mkv`/`.webm` karaoke files, parsing `DiscID - Artist - Title` and `[Brand]` tags while keeping local file paths private.
   - **DJ Approval Gate:** Incoming requests land in **Requests Inbox** first; approve into your queue or decline with one-click reasons shown to the singer.
   - **Virtual DJ Sidekick:** Native Windows **drag-and-drop** straight from the app onto a Virtual DJ deck or Sidelist, plus a configurable **Virtual DJ Watched Requests Folder**.
   - **Missing Track Sourcing Drawer:** Built-in zero-API-key YouTube Karaoke Search, quick links to commercial karaoke stores (Karaoke Version, Sunfly), **Attach Local File**, and a configurable local CLI hook (e.g., `yt-dlp`).
   - **One-Click Live Songbook Publish:** Pushes the scanned songbook directly to Cloudflare KV in ~1 second.
   - **Permanent QR Code & Gig Controls:** Printable table cards, PNG download, Pause/Resume Requests toggle, optional Gig PIN, and Search Relay toggle.

---

## Commands

```powershell
# Install dependencies
npm install

# Run unit tests
npm test

# Build shared library, Cloudflare Worker + Guest Web App, and Electron DJ app
npm run build

# Run the Windows DJ Companion App locally
npm run dev:desktop

# Package Windows .exe installer & portable build (output in dj-desktop/release/)
npm run dist:win
```

See **[SETUP.md](./SETUP.md)** for deployment and DJ first-launch instructions.
