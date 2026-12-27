module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }

  const pin = process.env.ADMIN_PIN;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!pin || !supabaseUrl || !supabaseKey) {
    console.error('Admin API: Missing environment variables');
    return res.status(500).json({
      error: 'Missing Vercel environment variables.'
    });
  }

  if (req.headers['x-admin-pin'] !== pin) {
    return res.status(401).json({
      error: 'Incorrect admin PIN.'
    });
  }

  const url = supabaseUrl.replace(/\/+$/, '');

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    'Content-Type': 'application/json'
  };

  async function supabaseRequest(path, options = {}) {
    let response;

    try {
      response = await fetch(`${url}${path}`, {
        ...options,
        headers: {
          ...headers,
          ...(options.headers || {})
        }
      });
    } catch (error) {
      console.error('Supabase fetch failed:', error.message);
      console.error('Fetch cause:', error.cause);
      throw new Error('Cannot connect to Supabase. Check the connection and URL.');
    }

    const responseText = await response.text();

    if (!response.ok) {
      console.error(
        'Supabase HTTP error:',
        response.status,
        responseText
      );

      throw new Error(
        `Supabase error ${response.status}: ${responseText}`
      );
    }

    if (!responseText) {
      return null;
    }

    try {
      return JSON.parse(responseText);
    } catch (error) {
      console.error('Supabase returned invalid JSON:', responseText);
      throw new Error('Supabase returned an invalid response.');
    }
  }

  try {
    const body = req.body || {};

    const action = body.action;
    const recipe = body.recipe;
    const id = body.id;
    const fileName = body.fileName;
    const mimeType = body.mimeType;
    const base64 = body.base64;

    console.log('Admin API action:', action);

    // Check admin login
    if (action === 'check') {
      return res.status(200).json({ ok: true });
    }

    // Load all recipes
    if (action === 'list') {
      const recipes = await supabaseRequest(
        '/rest/v1/recipes?select=*&order=name.asc'
      );

      return res.status(200).json({
        recipes: recipes || []
      });
    }

    // Add or update recipe
    if (action === 'save') {
      if (!recipe || !recipe.name) {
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

      let path = '/rest/v1/recipes';
      let method = 'POST';

      if (recipe.id) {
        path += `?id=eq.${encodeURIComponent(recipe.id)}`;
        method = 'PATCH';
      }

      await supabaseRequest(path, {
        method,
        headers: {
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(row)
      });

      return res.status(200).json({ ok: true });
    }

    // Delete recipe
    if (action === 'delete') {
      if (!id) {
        return res.status(400).json({
          error: 'Recipe ID required.'
        });
      }

      await supabaseRequest(
        `/rest/v1/recipes?id=eq.${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: {
            Prefer: 'return=minimal'
          }
        }
      );

      return res.status(200).json({ ok: true });
    }

    // Upload recipe image
    if (action === 'upload') {
      if (!base64 || !mimeType || !mimeType.startsWith('image/')) {
        return res.status(400).json({
          error: 'Valid image required.'
        });
      }

      const ext = (fileName || 'photo.jpg')
        .split('.')
        .pop()
        .replace(/[^a-z0-9]/gi, '')
        .toLowerCase() || 'jpg';

      const storagePath = `zyra/${Date.now()}.${ext}`;

      const imageBytes = Buffer.from(base64, 'base64');

      let response;

      try {
        response = await fetch(
          `${url}/storage/v1/object/recipe-images/${storagePath}`,
          {
            method: 'POST',
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
              'Content-Type': mimeType,
              'x-upsert': 'true'
            },
            body: imageBytes
          }
        );
      } catch (error) {
        console.error('Image upload fetch failed:', error.message);
        console.error('Fetch cause:', error.cause);
        throw new Error('Cannot connect to Supabase Storage.');
      }

      if (!response.ok) {
        const errorText = await response.text();

        console.error(
          'Storage upload error:',
          response.status,
          errorText
        );

        throw new Error(`Storage error ${response.status}: ${errorText}`);
      }

      return res.status(200).json({
        url: `${url}/storage/v1/object/public/recipe-images/${storagePath}`
      });
    }

    return res.status(400).json({
      error: 'Unknown action.'
    });

  } catch (error) {
    console.error(
      'Admin API FAILED:',
      error.stack || error.message || error
    );

    return res.status(500).json({
      error: error.message || 'Server error'
    });
  }
};
