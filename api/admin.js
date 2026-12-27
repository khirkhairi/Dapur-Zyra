module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }

  const pin = process.env.ADMIN_PIN;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!pin || !url || !key) {
    console.error('Admin API: Missing environment variables.');
    return res.status(500).json({
      error: 'Missing Vercel environment variables.'
    });
  }

  if (req.headers['x-admin-pin'] !== pin) {
    return res.status(401).json({ error: 'Incorrect admin PIN.' });
  }

  const { action, recipe, id, fileName, mimeType, base64 } = req.body || {};

  console.log('Admin API action:', action);

  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json'
  };

  const call = async (path, options = {}) => {
    console.log('Supabase request:', path);

    const r = await fetch(`${url}${path}`, {
     let r;

try {
  r = await fetch(`${url}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
} catch (e) {
  console.error('Fetch cause:', e.cause);
  console.error('Fetch error name:', e.name);
  console.error('Fetch error message:', e.message);
  console.error('Supabase URL:', url);
  throw e;
}

    const body = await r.text();

    if (!r.ok) {
      console.error('Supabase response error:', r.status, body);
      throw new Error(`Supabase ${r.status}: ${body}`);
    }

    return body ? JSON.parse(body) : null;
  };

  try {
    if (action === 'check') {
      return res.status(200).json({ ok: true });
    }

    if (action === 'list') {
      const recipes = await call(
        '/rest/v1/recipes?select=*&order=name.asc'
      );

      console.log('Recipe list loaded:', recipes.length);

      return res.status(200).json({ recipes });
    }

    if (action === 'save') {
      if (!recipe?.name) {
        return res.status(400).json({
          error: 'Recipe name required.'
        });
      }

      const row = {
        name: recipe.name,
        photo: recipe.photo || '',
        ingredients: recipe.ingredients || '',
        method: recipe.method || '',
        note: recipe.note || '',
        updated_at: new Date().toISOString()
      };

      const path = recipe.id
        ? `/rest/v1/recipes?id=eq.${encodeURIComponent(recipe.id)}`
        : '/rest/v1/recipes';

      await call(path, {
        method: recipe.id ? 'PATCH' : 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(row)
      });

      return res.status(200).json({ ok: true });
    }

    if (action === 'delete') {
      await call(
        `/rest/v1/recipes?id=eq.${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' }
        }
      );

      return res.status(200).json({ ok: true });
    }

    if (action === 'upload') {
      if (!base64 || !mimeType?.startsWith('image/')) {
        return res.status(400).json({
          error: 'Valid image required.'
        });
      }

      const ext = (fileName?.split('.').pop() || 'jpg')
        .replace(/[^a-z0-9]/gi, '')
        .toLowerCase();

      const path = `zyra/${Date.now()}.${ext}`;
      const bytes = Buffer.from(base64, 'base64');

      const r = await fetch(
        `${url}/storage/v1/object/recipe-images/${path}`,
        {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': mimeType,
            'x-upsert': 'true'
          },
          body: bytes
        }
      );

      if (!r.ok) {
        const errorText = await r.text();
        console.error('Storage upload error:', r.status, errorText);
        throw new Error(`Storage ${r.status}: ${errorText}`);
      }

      return res.status(200).json({
        url: `${url}/storage/v1/object/public/recipe-images/${path}`
      });
    }

    return res.status(400).json({ error: 'Unknown action.' });

  } catch (e) {
    console.error('Admin API FAILED:', action, e?.stack || e);

    return res.status(500).json({
      error: e.message || 'Server error'
    });
  }
}
