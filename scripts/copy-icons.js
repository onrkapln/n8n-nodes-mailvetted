// tsc only compiles .ts files; copy the icons and codex files into dist (n8n loads them via "file:mailvetted.svg").
const fs = require('fs');
const path = require('path');
for (const dir of ['credentials', 'nodes/MailVetted']) {
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.svg') || f.endsWith('.json')) {
      fs.mkdirSync(path.join('dist', dir), { recursive: true });
      fs.copyFileSync(path.join(dir, f), path.join('dist', dir, f));
    }
  }
}
