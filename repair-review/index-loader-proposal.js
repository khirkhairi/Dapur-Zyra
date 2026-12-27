async function dzLoadPublic(){
  try {
    const response = await fetch(
      DZ_SUPABASE_URL + "/rest/v1/recipes?select=*&order=title.asc",
      { headers: { apikey: DZ_SUPABASE_KEY } }
    );
    if (!response.ok) throw new Error("Supabase public recipe request failed: " + response.status);
    const rows = await response.json();
    if (rows.length) {
      recipes = rows.map(r => ({
        id: r.id,
        name: r.title || "",
        photo: r.image_url || "",
        ingredients: Array.isArray(r.ingredients) ? r.ingredients.join("\n") : (r.ingredients || ""),
        method: Array.isArray(r.instructions) ? r.instructions.join("\n") : (r.instructions || ""),
        note: r.kitchen_note || ""
      }));
      render();
    }
    // If the table is empty, keep the current bundled starter list on screen.
  } catch(e) {
    console.warn("Supabase public recipe fetch unavailable; showing bundled recipes.", e);
  }
}
dzLoadPublic();
