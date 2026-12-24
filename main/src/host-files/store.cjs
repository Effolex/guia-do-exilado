'use strict';
const fs = require('node:fs');
const path = require('node:path');

// An antivirus scan can hold the file for a moment: retried before the older backup is used.
function readWithRetry(file) {
  for (let i = 0; ; i++) {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (i >= 4 || !err || (err.code !== 'EBUSY' && err.code !== 'EPERM')) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

class JsonStore {
  // objectOnly: a file holding null or a list counts as damaged too.
  constructor(dir, name, onProblem, { objectOnly = false } = {}) {
    this.objectOnly = objectOnly;
    this.file = path.join(dir, name + '.json');
    this.backup = path.join(dir, name + '.bak.json');
    this.onProblem = onProblem || (() => {});
    fs.mkdirSync(dir, { recursive: true });
  }

  read() {
    let text;
    try {
      text = readWithRetry(this.file);
    } catch (err) {
      if (err && err.code === 'ENOENT') return null; // first launch
      this.onProblem({ kind: 'write', file: this.file, error: String((err && err.code) || err) });
      return this.readBackup();
    }
    try {
      // Notepad saves UTF-8 with a BOM, which JSON.parse rejects.
      return this.parse(text);
    } catch {
      // Keeps the damaged file for the player (or for support) and falls back to the last good copy.
      try {
        fs.renameSync(this.file, this.asideName());
      } catch {
        /* the copy aside is a courtesy: the backup below still protects the data */
      }
      const restored = this.readBackup();
      this.onProblem({ kind: 'corrupt', file: this.file, restored: restored !== null });
      return restored;
    }
  }

  readBackup() {
    try {
      return this.parse(fs.readFileSync(this.backup, 'utf8'));
    } catch {
      return null;
    }
  }

  parse(text) {
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (this.objectOnly && (!data || typeof data !== 'object' || Array.isArray(data))) throw new Error('not an object');
    return data;
  }

  asideName() {
    return this.file.replace(/\.json$/, `.corrupt-${Date.now()}.json`);
  }

  isMissing() {
    return !fs.existsSync(this.file);
  }

  // Copies the file as it is to the side; false when that failed.
  keepCopy() {
    try {
      if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.asideName());
      return true;
    } catch {
      return false;
    }
  }

  // Saving the same text again would replace the older copy with this one.
  isSaved(text) {
    try {
      return fs.readFileSync(this.file, 'utf8') === text;
    } catch {
      return false;
    }
  }

  // false when the data could not be saved.
  write(data) {
    const tmp = this.file + '.tmp';
    try {
      const text = JSON.stringify(data, null, 2);
      if (this.isSaved(text)) return true;
      fs.writeFileSync(tmp, text, 'utf8');
      // The previous version becomes the backup; it is only replaced by a file that was written completely.
      try {
        if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.backup);
      } catch {
        // Best effort: a backup locked for a moment (antivirus) keeps the older copy and must not cost the save itself.
      }
      fs.renameSync(tmp, this.file);
      return true;
    } catch (err) {
      this.onProblem({ kind: 'write', file: this.file, error: String((err && err.code) || err) });
      return false;
    }
  }
}

module.exports = { JsonStore };
