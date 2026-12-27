export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const pin = process.env.ADMIN_PIN;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!pin || !url || !key) return res.status(500).json({ error: 'Missing Vercel environment variables.' });
  if (req.headers['x-admin-pin'] !== pin) return res.status(401).json({ error: 'Incorrect admin PIN.' });
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const call = async (path, options={}) => {
    const r = await fetch(`${url}${path}`, { ...options, headers: { ...headers, ...(options.headers||{}) } });
    const body = await r.text();
    if (!r.ok) throw new Error(body || `Supabase error ${r.status}`);
    return body ? JSON.parse(body) : null;
  };
  try {
    const { action, recipe, id, fileName, mimeType, base64 } = req.body || {};
    if (action === 'check') return res.status(200).json({ ok: true });
    if (action === 'list') return res.status(200).json({ recipes: await call('/rest/v1/recipes?select=*&order=name.asc') });
    if (action === 'save') {
      if (!recipe?.name) return res.status(400).json({ error: 'Recipe name required.' });
      const row = { name: recipe.name, photo: recipe.photo||'', ingredients: recipe.ingredients||'', method: recipe.method||'', note: recipe.note||'', updated_at: new Date().toISOString() };
      const path = recipe.id ? `/rest/v1/recipes?id=eq.${encodeURIComponent(recipe.id)}` : '/rest/v1/recipes';
      await call(path, { method: recipe.id ? 'PATCH' : 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      return res.status(200).json({ ok: true });
    }
    if (action === 'delete') { await call(`/rest/v1/recipes?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); return res.status(200).json({ ok: true }); }
    if (action === 'upload') {
      if (!base64 || !mimeType?.startsWith('image/')) return res.status(400).json({ error: 'Valid image required.' });
      const ext = (fileName?.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi,'').toLowerCase();
      const path = `zyra/${Date.now()}.${ext}`;
      const bytes = Buffer.from(base64, 'base64');
      const r = await fetch(`${url}/storage/v1/object/recipe-images/${path}`, { method:'POST', headers:{ apikey:key, Authorization:`Bearer ${key}`, 'Content-Type':mimeType, 'x-upsert':'true' }, body:bytes });
      if (!r.ok) throw new Error(await r.text());
      return res.status(200).json({ url: `${url}/storage/v1/object/public/recipe-images/${path}` });
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (e) { return res.status(500).json({ error: e.message || 'Server error' }); }
}
