# 🎤 Curzaoke Collection — Quick DJ Setup & Gig Guide

Welcome to **Curzaoke Collection** (*everybody's a star*)! Everything for the website (`https://curzaoke.github.io/`) and cloud backend is already pre-configured — your brother only needs to do this quick 5-minute setup once on his DJ laptop.

---

## ⚡ Part 1: 5-Minute First-Time Setup (Windows Laptop)

### Step 1 — Install the App
1. Double-click **`Curzaoke Collection Setup 1.0.0.exe`**.
   * *If Windows SmartScreen shows "Windows protected your PC"*, click **More info → Run anyway** (normal for brand-new custom apps!).
2. Click **Next → Install → Finish**. A blue sapphire **Curzaoke** pick icon will appear on the Desktop and Start Menu.

### Step 2 — Enter Your DJ Passkey (Once)
1. Open **Curzaoke Collection** and click **Settings** in the left sidebar.
2. Paste your **DJ Passkey** into the **DJ Passkey** box and click **Save Settings**.
3. The badge in the top bar will turn green: **`● Booth Live`**. *(You never have to type it again — it stays encrypted on the laptop!)*

### Step 3 — Link Your Karaoke Folders
1. Click **Library & Scan** in the left sidebar.
2. Click **Add Folder** and pick your karaoke folders (e.g. `E:\Karaoke` — supports `.mp4`, `.zip`, `.mp3+.cdg`, `.mkv`, `.webm`).
3. Click **Scan Folders**, then click **Publish Songbook Live**.
   * All your tracks instantly appear on **`https://curzaoke.github.io/`**, automatically cleaned and sorted into categories!
   * Anytime you drop new karaoke files into those folders in the future, Curzaoke auto-syncs them live in the background.

### Step 4 — Enable 1-Click Downloads & VirtualDJ Folders
1. In **Settings**, click **Install Automatically** next to **Karaoke Downloader Helper** (~23 MB, automatic).
2. Click **Install Pack** next to **1-Click VirtualDJ Folder Pack**.
   * This creates `Curzaoke Live Queue.m3u`, `Curzaoke Requests\`, and `Curzaoke Overlay\` directly inside `Documents\VirtualDJ\`.
   * Pin `Curzaoke Requests` in VirtualDJ's browser so freshly downloaded songs show up immediately!

---

## 🎶 Part 2: Running a Live Gig Night

1. **Put the QR Code on the Karaoke TV / Projector**
   * Go to **QR & Gig Controls** → optionally set a 4-digit **Venue PIN** (stops pranksters outside the pub!).
   * Click **Show Floating TV QR Overlay** to drop a crisp gold-and-navy QR card straight onto your 2nd screen (TV/Projector), **OR** click **Export VDJ Overlay PNGs** to use VirtualDJ's built-in Video Overlay!
2. **Float Curzaoke Right Over VirtualDJ (`Ctrl + Shift + K`)**
   * Click **Dock Over VirtualDJ** (bottom-left) or press **`Ctrl + Shift + K`** anytime.
   * Curzaoke collapses into a floating blue sapphire pick with a live request badge right over VirtualDJ — drag it anywhere, resize from the corners, or tap it to slide open your queue without ever leaving VirtualDJ!
3. **Approve, Preview & Download Requests**
   * **Requests Inbox** sorts first-time singers to the top automatically (**Fair Rotation: ON**).
   * Click **Source / Search** (or **Find Songs** in the sidebar) to hear an instant 20-second ad-free karaoke preview and click **Download** to save straight into VirtualDJ.
   * Click **Approve** to move a singer into **Approved Queue**.
4. **Call Singers to the Stage**
   * In **Approved Queue**:
     * Click **`⚡ Up Next Alert`** to give the next singer a 1-song heads-up.
     * Click **`🎤 Call to Stage`** when it's their turn — their phone buzzes with **`🎤 On My Way!`** and **`⏰ Need 1 Min!`** quick-reply buttons, starting a live 60-second countdown right on your screen!
   * Drag the green **`Drag to VDJ Karaoke`** pill straight into VirtualDJ's Karaoke Sideview (it automatically carries their **Singer Name + Song Title**!).
   * If they don't show up, hit **Missed Stage** (lets them tap *Re-Request* on their phone) — or click the **Shield** icon to **Block Tonight (14h)** or **Perma-Ban** (and manage/unblock anyone anytime in the **Blocked** tab!).

---

## 🚀 Part 3: Sending Future Updates to Your Brother (Super Easy!)

### Guest Phone App (`https://curzaoke.github.io/`)
* **Updates automatically!** Whenever you push changes to GitHub, every guest gets the new version instantly the next time they scan the QR code.

### Windows Desktop App (`Curzaoke Collection`) — Built-in 1-Click Auto-Updater!
Your brother **never** needs USB sticks or big email attachments. To send him a new Windows update:
1. Bump `"version"` in `dj-desktop/package.json` (for example, `1.0.0` → `1.0.1`) and run `npm run dist:win` inside `dj-desktop/`.
2. Go to **`https://github.com/Curzaoke/Curzaoke.github.io/releases/new`**:
   * **Tag version:** `v1.0.1`
   * **Release title:** `Curzaoke Collection v1.0.1`
   * Drag-and-drop **`Curzaoke Collection Setup 1.0.1.exe`** into the **Attach binaries** box and click **Publish release**.
3. **Done!** The very next time your brother opens Curzaoke Collection (or clicks **Settings → Check Updates**), a golden banner pops up automatically:
   > **`New Curzaoke Update Available: v1.0.1` → `[Download & Install]`**
   He clicks **one button**, it downloads & runs the new installer automatically, and keeps all his settings, folders, and passkey intact!
