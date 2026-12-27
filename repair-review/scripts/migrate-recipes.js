/* One-time migration of the HTML's starter recipes into Supabase.
 * Safe by default: preview only. Run with --apply to write.
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in local environment.
 */
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const htmlPath = path.resolve(process.argv[2] || 'index.html');
const apply = process.argv.includes('--apply');
const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your local environment first.');

const html = fs.readFileSync(htmlPath, 'utf8');
const start = html.indexOf('const starter=');
const end = html.indexOf(']; let recipes', start);
if (start < 0 || end < 0) throw new Error('Could not locate starter recipe array in index.html.');
const arraySource = html.slice(start + 'const starter='.length, end + 1);
const starter = vm.runInNewContext(`(${arraySource})`, Object.create(null));
if (!Array.isArray(starter) || starter.length === 0) throw new Error('Starter recipe list was empty or invalid.');

const request = async (endpoint, options = {}) => {
  const response = await fetch(`${url}${endpoint}`, {
    ...options,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase ${response.status}: ${body}`);
  return body ? JSON.parse(body) : null;
};
const rows = starter.map(recipe => ({
  title: String(recipe.name || '').trim(),
  category: 'Resipi',
  description: '',
  image_url: recipe.photo || '',
  ingredients: String(recipe.ingredients || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
  instructions: String(recipe.method || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
  kitchen_note: recipe.note || ''
}));

(async () => {
  const existing = await request('/rest/v1/recipes?select=id&limit=1');
  if (existing.length) throw new Error('Migration stopped: recipes table already contains rows. No changes were made.');
  console.log(`Found ${rows.length} starter recipes. Images are embedded Base64 in the source HTML.`);
  console.log(rows.map((r, i) => `${i + 1}. ${r.title}`).join('\n'));
  if (!apply) {
    console.log('\nDRY RUN ONLY. Nothing was uploaded or inserted. Add --apply to run the migration.');
    return;
  }
  const bucket = 'recipe-images';
  const inserted = [];
  for (let i = 0; i < starter.length; i++) {
    const recipe = starter[i];
    const row = rows[i];
    if (recipe.photo && recipe.photo.startsWith('data:image/')) {
      const match = recipe.photo.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) throw new Error(`Invalid embedded image for ${row.title}`);
      const mime = match[1];
      const ext = mime.split('/')[1].replace('jpeg', 'jpg');
      const filePath = `zyra/migrated-${i + 1}-${Date.now()}.${ext}`;
      const bytes = Buffer.from(match[2], 'base64');
      const upload = await fetch(`${url}/storage/v1/object/${bucket}/${filePath}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': mime, 'x-upsert': 'false' },
        body: bytes
      });
      if (!upload.ok) throw new Error(`Image upload failed for ${row.title}: ${upload.status} ${await upload.text()}`);
      row.image_url = `${url}/storage/v1/object/public/${bucket}/${filePath}`;
    }
    const result = await request('/rest/v1/recipes', {
      method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row)
    });
    inserted.push(result?.[0]?.id || row.title);
    console.log(`Inserted ${i + 1}/${rows.length}: ${row.title}`);
  }
  console.log(`Migration finished: ${inserted.length} recipes inserted.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
