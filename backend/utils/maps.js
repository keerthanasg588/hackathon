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

const SHIVAMOGGA_CENTER = { label: 'Shivamogga City Bus Stand', lat: 13.9301, lng: 75.5681 };
const MAX_AUTO_TRIP_KM = 60;
const SHIVAMOGGA_SERVICE_RADIUS_KM = 50;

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

function findNearestShivamoggaPlace(lat, lng) {
  let nearest = SHIVAMOGGA_PLACES[0];
  let minKm = Infinity;
  for (const p of SHIVAMOGGA_PLACES) {
    const d = haversineKm(lat, lng, p.lat, p.lng);
    if (d < minKm) {
      minKm = d;
      nearest = p;
    }
  }
  return { place: nearest, distanceKm: Number(minKm.toFixed(2)) };
}

function findKnownPlace(label) {
  if (!label) return null;
  const clean = String(label).trim().toLowerCase();
  if (!clean) return null;

  const exact = SHIVAMOGGA_PLACES.find((p) => p.label.toLowerCase() === clean);
  if (exact) return exact;

  const sub = SHIVAMOGGA_PLACES.find((p) => p.label.toLowerCase().includes(clean) || clean.includes(p.label.toLowerCase()));
  if (sub) return sub;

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
    if (matched) return { ...matched, isGps: false };
    return { label: input.trim(), lat: 13.9301, lng: 75.5681, isGps: false };
  }
  const hasExplicitCoords = Number.isFinite(Number(input?.lat)) && Number.isFinite(Number(input?.lng));
  const label = (input?.label || (hasExplicitCoords ? 'GPS Location' : 'Custom Location')).trim();
  const matched = hasExplicitCoords ? null : findKnownPlace(label);
  const lat = hasExplicitCoords ? Number(input.lat) : matched?.lat ?? 13.9301;
  const lng = hasExplicitCoords ? Number(input.lng) : matched?.lng ?? 75.5681;
  return { label, lat, lng, isGps: Boolean(input?.isGps || hasExplicitCoords) };
}

async function reverseGeocodeGps(lat, lng) {
  if (typeof fetch !== 'function') return null;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const a = data.address || {};
    const parts = [
      a.suburb || a.neighbourhood || a.road || a.village || a.town,
      a.city || a.county || a.state_district,
    ].filter(Boolean);
    return {
      shortLabel: parts.slice(0, 2).join(', ') || data.display_name?.split(',').slice(0, 2).join(',').trim() || null,
      displayName: data.display_name || null,
    };
  } catch {
    return null;
  }
}

async function searchPlacesNear(query, lat = null, lng = null) {
  const q = String(query || '').trim();
  const matches = q
    ? SHIVAMOGGA_PLACES.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())).map((p) => ({
        ...p,
        source: 'SHIVAMOGGA_STAND',
      }))
    : SHIVAMOGGA_PLACES.map((p) => ({ ...p, source: 'SHIVAMOGGA_STAND' }));

  if (!q || q.length < 2 || typeof fetch !== 'function') {
    return matches;
  }

  try {
    const centerLat = Number.isFinite(Number(lat)) ? Number(lat) : SHIVAMOGGA_CENTER.lat;
    const centerLng = Number.isFinite(Number(lng)) ? Number(lng) : SHIVAMOGGA_CENTER.lng;
    // Viewbox +/- 0.45 deg (~50 km) biased around active GPS or Shivamogga
    const viewbox = `${centerLng - 0.45},${centerLat + 0.45},${centerLng + 0.45},${centerLat - 0.45}`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&viewbox=${encodeURIComponent(viewbox)}&bounded=1&limit=6`;
    let res = await fetch(url, {
      headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
      signal: AbortSignal.timeout(2500),
    });
    let list = res.ok ? await res.json() : [];

    // Fallback to India-wide search if bounded box returned nothing
    if (!Array.isArray(list) || list.length === 0) {
      const wideUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&q=${encodeURIComponent(q)}&limit=5`;
      res = await fetch(wideUrl, {
        headers: { 'User-Agent': 'Auto_Booking_Shivamogga/1.0' },
        signal: AbortSignal.timeout(2500),
      });
      list = res.ok ? await res.json() : [];
    }

    const remote = (Array.isArray(list) ? list : []).map((item) => {
      const pLat = Number(item.lat);
      const pLng = Number(item.lon);
      const distKm = Number((haversineKm(centerLat, centerLng, pLat, pLng) * 1.25).toFixed(1));
      return {
        label: item.display_name.split(',').slice(0, 3).join(',').trim(),
        lat: pLat,
        lng: pLng,
        approxRoadKm: distKm,
        source: 'OPENSTREETMAP',
      };
    });

    return [...matches, ...remote].slice(0, 10);
  } catch {
    return matches;
  }
}

async function fetchOsrmRoadRoute(pickup, destination) {
  if (typeof fetch !== 'function') return null;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${destination.lng},${destination.lat}?overview=false`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = await res.json();
    const route = data?.routes?.[0];
    if (data.code === 'Ok' && route && Number.isFinite(route.distance)) {
      const distanceKm = Math.max(0.5, Number((route.distance / 1000).toFixed(1)));
      const etaMinutes = Math.max(2, Math.round((route.duration || distanceKm * 130) / 60));
      return { distanceKm, etaMinutes };
    }
    return null;
  } catch {
    return null;
  }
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
  if (sameLabel || straightKm < 0.12) {
    const err = new Error('Pickup and destination must be different locations (at least 120 m apart).');
    err.statusCode = 400;
    throw err;
  }

  let resultRoute = null;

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
        resultRoute = {
          pickup: { label: pickup.label, lat: pickup.lat, lng: pickup.lng },
          destination: { label: destination.label, lat: destination.lat, lng: destination.lng },
          distanceKm,
          straightLineKm: Number(straightKm.toFixed(1)),
          etaMinutes,
          mapMode: 'GOOGLE_MAPS',
          routeNote: 'Live road distance & ETA from Google Maps Distance Matrix API.',
        };
      }
    } catch (err) {
      console.warn('[Maps] Google Maps failed, falling back to DEMO MAP MODE:', err.message);
    }
  }

  if (!resultRoute) {
    // Only use curated landmark distances when neither endpoint is raw GPS coordinates
    if (!pickup.isGps && !destination.isGps) {
      const k1 = `${pickup.label.toLowerCase()}|${destination.label.toLowerCase()}`;
      const k2 = `${destination.label.toLowerCase()}|${pickup.label.toLowerCase()}`;
      const curated = DEMO_PAIR_DISTANCES[k1] || DEMO_PAIR_DISTANCES[k2];
      if (curated) {
        resultRoute = {
          pickup: { label: pickup.label, lat: pickup.lat, lng: pickup.lng },
          destination: { label: destination.label, lat: destination.lat, lng: destination.lng },
          distanceKm: curated.distanceKm,
          straightLineKm: Number(straightKm.toFixed(1)),
          etaMinutes: curated.etaMinutes,
          mapMode: 'DEMO_MAP_MODE',
          routeNote: 'DEMO MAP MODE — Curated Shivamogga road distance & ETA (not Google Maps API).',
        };
      }
    }

    // For real GPS or custom pairs, measure real road distance via OSRM first, else Haversine × 1.28
    if (!resultRoute) {
      const osrm = await fetchOsrmRoadRoute(pickup, destination);
      if (osrm) {
        resultRoute = {
          pickup: { label: pickup.label, lat: pickup.lat, lng: pickup.lng },
          destination: { label: destination.label, lat: destination.lat, lng: destination.lng },
          distanceKm: osrm.distanceKm,
          straightLineKm: Number(straightKm.toFixed(1)),
          etaMinutes: osrm.etaMinutes,
          mapMode: 'DEMO_MAP_MODE',
          routeNote: `DEMO MAP MODE — GPS road distance via OpenStreetMap (${Number(straightKm.toFixed(1))} km straight-line, ${osrm.distanceKm} km by road).`,
        };
      } else {
        const distanceKm = Math.max(0.5, Number((straightKm * 1.28).toFixed(1)));
        const etaMinutes = Math.max(5, Math.round(distanceKm * 2.2));
        resultRoute = {
          pickup: { label: pickup.label, lat: pickup.lat, lng: pickup.lng },
          destination: { label: destination.label, lat: destination.lat, lng: destination.lng },
          distanceKm,
          straightLineKm: Number(straightKm.toFixed(1)),
          etaMinutes,
          mapMode: 'DEMO_MAP_MODE',
          routeNote: `DEMO MAP MODE — GPS Haversine × 1.28 road estimate (${Number(straightKm.toFixed(1))} km straight-line).`,
        };
      }
    }
  }

  // Prevent absurd inter-city fares (e.g. when desktop IP/GPS is 250+ km away in another city)
  if (resultRoute.distanceKm > MAX_AUTO_TRIP_KM) {
    const err = new Error(
      `Calculated GPS distance is ${resultRoute.distanceKm} km, which exceeds the ${MAX_AUTO_TRIP_KM} km local auto-rickshaw service limit. ` +
        `Your device GPS appears far from the selected destination (desktop Wi-Fi/IP geolocation often resolves to another city). ` +
        `Please select a nearby destination within ${MAX_AUTO_TRIP_KM} km or switch Pickup to a Shivamogga landmark.`
    );
    err.statusCode = 400;
    throw err;
  }

  return resultRoute;
}

module.exports = {
  SHIVAMOGGA_PLACES,
  SHIVAMOGGA_CENTER,
  SHIVAMOGGA_SERVICE_RADIUS_KM,
  MAX_AUTO_TRIP_KM,
  haversineKm,
  findNearestShivamoggaPlace,
  reverseGeocodeGps,
  searchPlacesNear,
  estimateRoute,
  resolvePlace,
  findKnownPlace,
};
