/**
 * Best-effort coordinate hints from PDF bytes (cleartext streams).
 * Rwanda bounds used to filter false positives.
 */
function inRwandaBounds(lat, lng) {
  return lat >= -3 && lat <= 0 && lng >= 28.5 && lng <= 31.5;
}

function parsePair(a, b) {
  const lat = Number(a);
  const lng = Number(b);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!inRwandaBounds(lat, lng) && !inRwandaBounds(lng, lat)) return null;
  if (inRwandaBounds(lat, lng)) return { lat, lng };
  if (inRwandaBounds(lng, lat)) return { lat: lng, lng: lat };
  return null;
}

/**
 * @param {File} file
 * @returns {Promise<{ lat: number, lng: number } | null>}
 */
export async function extractCoordinatesFromPdf(file) {
  if (!file || file.type !== 'application/pdf') return null;
  try {
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('latin1').decode(buffer);

    const labeled = [
      /lat(?:itude)?\s*[:=]?\s*(-?\d{1,2}\.\d{3,8})[\s,;]+lon(?:gitude)?\s*[:=]?\s*(-?\d{1,3}\.\d{3,8})/gi,
      /lon(?:gitude)?\s*[:=]?\s*(-?\d{1,3}\.\d{3,8})[\s,;]+lat(?:itude)?\s*[:=]?\s*(-?\d{1,2}\.\d{3,8})/gi,
    ];
    for (const pattern of labeled) {
      const match = pattern.exec(text);
      if (match) {
        const pair = parsePair(match[1], match[2]);
        if (pair) return pair;
      }
    }

    const decimalPair = /(-?\d{1,2}\.\d{4,8})\s*[,;]\s*(-?\d{2,3}\.\d{4,8})/g;
    let hit;
    while ((hit = decimalPair.exec(text)) !== null) {
      const pair = parsePair(hit[1], hit[2]);
      if (pair) return pair;
    }
  } catch {
    return null;
  }
  return null;
}
