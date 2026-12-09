// tsc sadece .ts derler; ikonları dist'e kopyalar (n8n "file:mailvetted.svg" ile okur).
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
