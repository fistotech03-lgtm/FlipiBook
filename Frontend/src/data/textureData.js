const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL !== undefined ? import.meta.env.VITE_BACKEND_URL : '') || '';
const TEXTURE_BASE_URL = BACKEND_URL ? `${BACKEND_URL}/textures` : '/textures';

export const textureData = [
  {
    id: "none",
    name: "None",
    category: "All",
    preview: null,
    maps: {},
  },
];

let cachedMaterials = null;

export const fetchMaterials = async ({ force = false } = {}) => {
  if (cachedMaterials && !force) return cachedMaterials;
  try {
    const res = await fetch(`${BACKEND_URL}/api/presets/materials?_t=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store'
    });
    if (res.ok) {
      const json = await res.json();
      const list = Array.isArray(json?.materials) ? json.materials : [];
      const normalized = list.map((m) => ({
        ...m,
        id: m.id || m._id,
        name: m.name || 'Material',
        category: m.category || 'General',
        preview: m.preview || null,
        maps: m.maps || {}
      }));
      cachedMaterials = [...textureData, ...normalized];
      return cachedMaterials;
    }
  } catch (err) {
    console.warn('[textureData] Failed to fetch preset materials:', err);
  }
  cachedMaterials = textureData;
  return textureData;
};
