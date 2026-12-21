import fs from 'node:fs';

export class KaraokeFolderWatcher {
  private watchers: fs.FSWatcher[] = [];
  private debounceTimer: NodeJS.Timeout | null = null;
  private onChangeCallback: () => void;

  constructor(onChangeCallback: () => void) {
    this.onChangeCallback = onChangeCallback;
  }

  watch(folders: string[]): void {
    this.stop();
    const unique = Array.from(new Set(folders.map((f) => f.trim()).filter(Boolean)));

    for (const dir of unique) {
      try {
        if (!fs.existsSync(dir)) continue;
        const watcher = fs.watch(dir, { recursive: true }, (_eventType, filename) => {
          if (typeof filename === 'string') {
            const lower = filename.toLowerCase();
            // Ignore temp/partial download files until finished
            if (lower.endsWith('.part') || lower.endsWith('.ytdl') || lower.endsWith('.tmp')) {
              return;
            }
          }
          this.scheduleTrigger();
        });
        watcher.on('error', () => {
          // Ignore transient folder access errors
        });
        this.watchers.push(watcher);
      } catch {
        // Ignore unavailable folders
      }
    }
  }

  private scheduleTrigger(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.onChangeCallback();
    }, 4000);
  }

  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    for (const w of this.watchers) {
      try {
        w.close();
      } catch {
        // ignore
      }
    }
    this.watchers = [];
  }
}
