let cache = null;
let loadPromise = null;

export async function loadRwandaLocations() {
  if (cache) return cache;
  if (!loadPromise) {
    loadPromise = fetch(`${process.env.PUBLIC_URL || ''}/rwanda-locations.json`)
      .then((res) => {
        if (!res.ok) {
          throw new Error('Failed to load Rwanda location data');
        }
        return res.json();
      })
      .then((data) => {
        cache = data && typeof data === 'object' ? data : {};
        return cache;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export function getProvinces(tree) {
  if (!tree) return [];
  return Object.keys(tree).sort((a, b) => a.localeCompare(b));
}

export function getDistricts(tree, province) {
  if (!tree || !province || !tree[province]) return [];
  return Object.keys(tree[province]).sort((a, b) => a.localeCompare(b));
}

export function getSectors(tree, province, district) {
  if (!tree || !province || !district) return [];
  const districts = tree[province];
  if (!districts || !districts[district]) return [];
  return Object.keys(districts[district]).sort((a, b) => a.localeCompare(b));
}

export function getCells(tree, province, district, sector) {
  if (!tree || !province || !district || !sector) return [];
  const sectors = tree[province]?.[district];
  if (!sectors || !sectors[sector]) return [];
  return Object.keys(sectors[sector]).sort((a, b) => a.localeCompare(b));
}

export function getVillages(tree, province, district, sector, cell) {
  if (!tree || !province || !district || !sector || !cell) return [];
  const villages = tree[province]?.[district]?.[sector]?.[cell];
  return Array.isArray(villages) ? [...villages].sort((a, b) => a.localeCompare(b)) : [];
}

export function findProvinceForDistrict(tree, districtName) {
  const district = String(districtName || '').trim();
  if (!tree || !district) return '';
  for (const province of Object.keys(tree)) {
    if (tree[province] && Object.prototype.hasOwnProperty.call(tree[province], district)) {
      return province;
    }
  }
  return '';
}

export function formatLocationPath(parts) {
  return parts.filter((p) => String(p || '').trim()).join(' › ');
}
