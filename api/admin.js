module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabasePublishableKey || !supabaseUrl || !supabaseKey) {
    console.error('Admin API: Missing environment variables');
    return res.status(500).json({ error: 'Missing Vercel environment variables.' });
  }
  const authHeader = req.headers.authorization || '';
  const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!accessToken) return res.status(401).json({ error: 'Please sign in with Supabase Auth.' });
  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: supabasePublishableKey, Authorization: `Bearer ${accessToken}` } });
  if (!authResponse.ok) return res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
  const authUser = await authResponse.json();
  if (authUser?.app_metadata?.role !== 'admin') return res.status(403).json({ error: 'Admin access required. This account does not have the admin role.' });

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    'Content-Type': 'application/json'
  };
  async function supabaseRequest(path, options = {}) {
    const response = await fetch(`${supabaseUrl}${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers || {}) }
    });
    const text = await response.text();
    if (!response.ok) {
      console.error('Supabase HTTP error:', response.status, text);
      throw new Error(`Supabase error ${response.status}: ${text}`);
    }
    return text ? JSON.parse(text) : null;
  }
  const fromDb = row => ({
    id: row.id,
    name: row.title || '',
    photo: row.image_url || '',
    ingredients: Array.isArray(row.ingredients) ? row.ingredients.join('\n') : (row.ingredients || ''),
    method: Array.isArray(row.instructions) ? row.instructions.join('\n') : (row.instructions || ''),
    note: row.kitchen_note || ''
  });
  const toDb = recipe => ({
    title: String(recipe.name || '').trim(),
    category: String(recipe.category || 'Resipi').trim(),
    description: String(recipe.description || '').trim(),
    image_url: recipe.photo || '',
    ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients : String(recipe.ingredients || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    instructions: Array.isArray(recipe.method) ? recipe.method : String(recipe.method || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    kitchen_note: recipe.note || '',
    updated_at: new Date().toISOString()
  });

  try {
    const body = req.body || {};
    if (body.action === 'user-invite') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
      }
      const invited = await supabaseRequest('/auth/v1/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      if (!invited?.id) return res.status(502).json({ error: 'Invitation was not created.' });
      // Assign the trusted admin role only from this server after successful invite.
      await supabaseRequest('/auth/v1/admin/users/' + encodeURIComponent(invited.id), {
        method: 'PUT',
        body: JSON.stringify({ app_metadata: { ...(invited.app_metadata || {}), role: 'admin' } })
      });
      return res.status(200).json({ ok: true, email, id: invited.id });
    }

    if (body.action === 'users-list') {
      const data = await supabaseRequest('/auth/v1/admin/users?page=1&per_page=100');
      const users = (data?.users || []).map(user => ({
        id: user.id,
        email: user.email || '',
        role: user.app_metadata?.role === 'admin' ? 'admin' : 'user',
        confirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
        created_at: user.created_at || null,
        last_sign_in_at: user.last_sign_in_at || null
      }));
      return res.status(200).json({ users });
    }

    if (body.action === 'user-delete') {
      const id = String(body.id || '').trim();
      if (!id) return res.status(400).json({ error: 'User ID required.' });
      if (id === authUser.id) return res.status(400).json({ error: 'You cannot remove your own account.' });
      await supabaseRequest('/auth/v1/admin/users/' + encodeURIComponent(id), { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }

    if (body.action === 'check') return res.status(200).json({ ok: true });

    if (body.action === 'list') {
      const rows = await supabaseRequest('/rest/v1/recipes?select=*&order=title.asc');
      return res.status(200).json({ recipes: (rows || []).map(fromDb) });
    }

    if (body.action === 'seed') {
      const recipes = Array.isArray(body.recipes) ? body.recipes : [];
      if (!recipes.length) return res.status(400).json({ error: 'No bundled recipes supplied.' });
      const existing = await supabaseRequest('/rest/v1/recipes?select=id&limit=1');
      if (existing && existing.length) return res.status(409).json({ error: 'Recipe table is not empty; refusing to seed duplicates.' });
      const rows = recipes.filter(r => r && String(r.name || '').trim()).map(toDb);
      const inserted = await supabaseRequest('/rest/v1/recipes', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows)
      });
      return res.status(200).json({ ok: true, count: Array.isArray(inserted) ? inserted.length : rows.length });
    }

    if (body.action === 'save') {
      const recipe = body.recipe;
      if (!recipe || !String(recipe.name || '').trim()) return res.status(400).json({ error: 'Recipe name required.' });
      const row = toDb(recipe);
      let path = '/rest/v1/recipes';
      let method = 'POST';
      if (recipe.id) {
        path += `?id=eq.${encodeURIComponent(recipe.id)}`;
        method = 'PATCH';
      }
      const saved = await supabaseRequest(path, { method, headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      if (recipe.id && (!Array.isArray(saved) || saved.length === 0)) {
        return res.status(404).json({ error: 'Recipe not found. Nothing was updated.' });
      }
      return res.status(200).json({ ok: true, id: saved?.[0]?.id || recipe.id || null });
    }

    if (body.action === 'delete') {
      if (!body.id) return res.status(400).json({ error: 'Recipe ID required.' });
      await supabaseRequest(`/rest/v1/recipes?id=eq.${encodeURIComponent(body.id)}`, {
        method: 'DELETE', headers: { Prefer: 'return=minimal' }
      });
      return res.status(200).json({ ok: true });
    }

    if (body.action === 'upload') {
      if (!body.base64 || !body.mimeType || !body.mimeType.startsWith('image/')) {
        return res.status(400).json({ error: 'Valid image required.' });
      }
      // Keep decoded image payload safely below typical serverless request limits.
      if (body.base64.length > 2_000_000) {
        return res.status(413).json({ error: 'Image is too large. Please choose a smaller photo or use the image compressor.' });
      }
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.base64)) {
        return res.status(400).json({ error: 'Image data is not valid Base64.' });
      }
      const ext = (body.fileName || 'photo.jpg').split('.').pop().replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
      const storagePath = `zyra/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const bytes = Buffer.from(body.base64, 'base64');
      const response = await fetch(`${supabaseUrl}/storage/v1/object/recipe-images/${storagePath}`, {
        method: 'POST',
        headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, 'Content-Type': body.mimeType, 'x-upsert': 'true' },
        body: bytes
      });
      if (!response.ok) throw new Error(`Storage error ${response.status}: ${await response.text()}`);
      return res.status(200).json({ url: `${supabaseUrl}/storage/v1/object/public/recipe-images/${storagePath}` });
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (error) {
    console.error('Admin API FAILED:', error.stack || error.message || error);
    return res.status(500).json({ error: error.message || 'Server error' });
  }
};
