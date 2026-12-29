const SHIVAMOGGA_PLACES = [
  { label: 'Shivamogga City Bus Stand', lat: 13.9301, lng: 75.5681 },
  { label: 'Kuvempu University', lat: 13.7336, lng: 75.6352 },
  { label: 'Shivamogga Railway Station', lat: 13.9339, lng: 75.5762 },
  { label: 'Gopi Circle', lat: 13.9299, lng: 75.5685 },
  { label: 'Sahyadri Science College', lat: 13.9331, lng: 75.5425 },
  { label: 'McGann District Hospital', lat: 13.9277, lng: 75.5579 },
  { label: 'Durgigudi', lat: 13.9242, lng: 75.5649 },
  { label: 'Vinoba Nagar', lat: 13.9462, lng: 75.5571 },
  { label: 'BH Road / JNNCE College', lat: 13.9675, lng: 75.5791 },
  { label: 'Shivamogga Airport (Rashtrakavi Kuvempu)', lat: 13.8615, lng: 75.5332 },
  { label: 'Gandhi Bazaar', lat: 13.9271, lng: 75.5718 },
  { label: 'KSRTC Depot', lat: 13.9316, lng: 75.5701 },
];

// Curated demo road distances for flagship hackathon demo pairs (clearly labelled DEMO MAP MODE)
const DEMO_PAIR_DISTANCES = {
  'shivamogga city bus stand|kuvempu university': { distanceKm: 28.4, etaMinutes: 46 },
  'shivamogga city bus stand|shivamogga railway station': { distanceKm: 2.1, etaMinutes: 8 },
  'shivamogga city bus stand|sahyadri science college': { distanceKm: 4.3, etaMinutes: 14 },
  'shivamogga city bus stand|mcgann district hospital': { distanceKm: 2.4, etaMinutes: 9 },
  'shivamogga city bus stand|vinoba nagar': { distanceKm: 3.8, etaMinutes: 12 },
  'shivamogga city bus stand|bh road / jnnce college': { distanceKm: 6.4, etaMinutes: 18 },
  'shivamogga city bus stand|shivamogga airport (rashtrakavi kuvempu)': { distanceKm: 13.6, etaMinutes: 26 },
  'shivamogga railway station|kuvempu university': { distanceKm: 29.2, etaMinutes: 48 },
  'gopi circle|durgigudi': { distanceKm: 1.5, etaMinutes: 6 },
};

const STOP_WORDS = new Set(['shivamogga', 'city', 'road', 'stand', 'circle', 'main', 'the', 'to', 'from']);

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findKnownPlace(label) {
  if (!label) return null;
  const clean = String(label).trim().toLowerCase();
  if (!clean) return null;

  // 1. Exact match
  const exact = SHIVAMOGGA_PLACES.find((p) => p.label.toLowerCase() === clean);
  if (exact) return exact;

  // 2. Full substring match (either direction)
  const sub = SHIVAMOGGA_PLACES.find((p) => p.label.toLowerCase().includes(clean) || clean.includes(p.label.toLowerCase()));
  if (sub) return sub;

  // 3. Distinctive keyword match (ignores generic words like "shivamogga")
  const words = clean.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (words.length > 0) {
    let best = null;
    let bestScore = 0;
    for (const p of SHIVAMOGGA_PLACES) {
      const pLower = p.label.toLowerCase();
      const score = words.reduce((acc, w) => acc + (pLower.includes(w) ? 1 : 0), 0);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) return best;
  }

  return null;
}

function resolvePlace(input) {
  if (typeof input === 'string') {
    const matched = findKnownPlace(input);
    if (matched) return matched;
    return { label: input.trim(), lat: 13.9301, lng: 75.5681 };
  }
  const label = (input?.label || 'Custom Location').trim();
  const matched = findKnownPlace(label);
  const lat = Number.isFinite(Number(input?.lat)) ? Number(input.lat) : matched?.lat ?? 13.9301;
  const lng = Number.isFinite(Number(input?.lng)) ? Number(input.lng) : matched?.lng ?? 75.5681;
  return { label, lat, lng };
}

async function estimateRoute(pickupInput, destinationInput) {
  const pickup = resolvePlace(pickupInput);
  const destination = resolvePlace(destinationInput);

  if (!pickup.label || !destination.label) {
    const err = new Error('Pickup and destination are required.');
    err.statusCode = 400;
    throw err;
  }

  const sameLabel = pickup.label.toLowerCase() === destination.label.toLowerCase();
  const straightKm = haversineKm(pickup.lat, pickup.lng, destination.lat, destination.lng);
  if (sameLabel || straightKm < 0.15) {
    const err = new Error('Pickup and destination must be different locations.');
    err.statusCode = 400;
    throw err;
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  const hasKey = Boolean(apiKey && apiKey.trim() !== '' && apiKey !== 'your_google_maps_api_key');

  if (hasKey && typeof fetch === 'function') {
    try {
      const origin = `${pickup.lat},${pickup.lng}`;
      const dest = `${destination.lat},${destination.lng}`;
      const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${encodeURIComponent(origin)}&destinations=${encodeURIComponent(dest)}&mode=driving&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url);
      const data = await res.json();
      const el = data?.rows?.[0]?.elements?.[0];
      if (data.status === 'OK' && el?.status === 'OK') {
        const distanceKm = Math.max(0.5, Number((el.distance.value / 1000).toFixed(1)));
        const etaMinutes = Math.max(2, Math.round(el.duration.value / 60));
        return {
          pickup,
          destination,
          distanceKm,
          etaMinutes,
          mapMode: 'GOOGLE_MAPS',
          routeNote: 'Live road distance & ETA from Google Maps Distance Matrix API.',
        };
      }
    } catch (err) {
      console.warn('[Maps] Google Maps failed, falling back to DEMO MAP MODE:', err.message);
    }
  }

  // Clearly labelled DEMO MAP MODE fallback
  const k1 = `${pickup.label.toLowerCase()}|${destination.label.toLowerCase()}`;
  const k2 = `${destination.label.toLowerCase()}|${pickup.label.toLowerCase()}`;
  const curated = DEMO_PAIR_DISTANCES[k1] || DEMO_PAIR_DISTANCES[k2];

  if (curated) {
    return {
      pickup,
      destination,
      distanceKm: curated.distanceKm,
      etaMinutes: curated.etaMinutes,
      mapMode: 'DEMO_MAP_MODE',
      routeNote: 'DEMO MAP MODE — Simulated Shivamogga road distance & ETA (not live Google Maps data).',
    };
  }

  const roadFactor = 1.28;
  const distanceKm = Math.max(0.5, Number((straightKm * roadFactor).toFixed(1)));
  const etaMinutes = Math.max(5, Math.round(distanceKm * 2.2));

  return {
    pickup,
    destination,
    distanceKm,
    etaMinutes,
    mapMode: 'DEMO_MAP_MODE',
    routeNote: 'DEMO MAP MODE — Estimated road distance using Haversine × 1.28 factor (not live Google Maps data).',
  };
}

module.exports = { SHIVAMOGGA_PLACES, estimateRoute, resolvePlace, findKnownPlace };
