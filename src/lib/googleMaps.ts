import { LatLng, haversineKm } from './geoPricing';
import { Language } from './routing';

let mapsLoadPromise: Promise<any> | null = null;
let loadedApiKey: string | null = null;
let leafletLoadPromise: Promise<any> | null = null;

export function getGoogleMapsApiKey(): string {
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem('VITE_GOOGLE_MAPS_API_KEY');
    if (stored && stored.trim()) {
      return stored.trim();
    }
  }
  return ((import.meta.env as any).VITE_GOOGLE_MAPS_API_KEY || '').trim();
}

export function setCustomGoogleMapsApiKey(key: string) {
  if (typeof window !== 'undefined') {
    if (key.trim()) {
      localStorage.setItem('VITE_GOOGLE_MAPS_API_KEY', key.trim());
    } else {
      localStorage.removeItem('VITE_GOOGLE_MAPS_API_KEY');
    }
  }
}

export function loadGoogleMapsApi(apiKeyOverride?: string): Promise<any> {
  const apiKey = (apiKeyOverride || getGoogleMapsApiKey()).trim();

  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not defined'));
  }

  const win = window as any;
  if (win.google && win.google.maps && typeof win.google.maps.Map === 'function') {
    return Promise.resolve(win.google);
  }

  if (!apiKey) {
    return Promise.reject(new Error('MISSING_API_KEY'));
  }

  if (mapsLoadPromise && loadedApiKey === apiKey) {
    return mapsLoadPromise;
  }

  loadedApiKey = apiKey;
  mapsLoadPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-google-maps-loader="true"]');
    if (existingScript) {
      existingScript.remove();
    }

    const callbackName = '__cyprusTransfersGoogleMapsInit';
    const finalize = async () => {
      try {
        if (win.google?.maps) {
          if (typeof win.google.maps.Map !== 'function' && typeof win.google.maps.importLibrary === 'function') {
            await win.google.maps.importLibrary('maps');
          }
          if (typeof win.google.maps.Map === 'function') {
            resolve(win.google);
            return;
          }
        }
        mapsLoadPromise = null;
        reject(new Error('Google Maps loaded without google.maps.Map constructor'));
      } catch (err) {
        mapsLoadPromise = null;
        reject(err);
      }
    };

    win[callbackName] = () => {
      delete win[callbackName];
      finalize();
    };

    const script = document.createElement('script');
    script.setAttribute('data-google-maps-loader', 'true');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&v=weekly&callback=${callbackName}`;
    script.async = true;
    script.defer = true;

    script.onerror = () => {
      delete win[callbackName];
      mapsLoadPromise = null;
      reject(new Error('Failed to load Google Maps script'));
    };

    document.head.appendChild(script);
  });

  return mapsLoadPromise;
}

/**
 * Loads Leaflet (OpenStreetMap) CSS & JS once from CDN as a free fallback
 * when VITE_GOOGLE_MAPS_API_KEY is not configured.
 */
export function loadLeaflet(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not defined'));
  }

  const win = window as any;
  if (win.L && win.L.map) {
    return Promise.resolve(win.L);
  }

  if (leafletLoadPromise) {
    return leafletLoadPromise;
  }

  leafletLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-leaflet-css="true"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      link.setAttribute('data-leaflet-css', 'true');
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => {
      if (win.L && win.L.map) {
        resolve(win.L);
      } else {
        leafletLoadPromise = null;
        reject(new Error('Leaflet loaded without L namespace'));
      }
    };
    script.onerror = () => {
      leafletLoadPromise = null;
      reject(new Error('Failed to load Leaflet'));
    };
    document.head.appendChild(script);
  });

  return leafletLoadPromise;
}

export interface PlaceSuggestion {
  id: string;
  main_text: string;
  secondary_text: string;
  description: string;
  source: 'google-new' | 'osm';
  coords?: LatLng;
}

/**
 * Searches Cyprus places using Google Places API (New) when API key is set,
 * falling back cleanly to OpenStreetMap Nominatim.
 */
export async function searchCyprusPlaces(
  query: string,
  language: Language,
  sessionToken?: string
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const apiKey = getGoogleMapsApiKey();
  if (apiKey) {
    try {
      const body: Record<string, any> = {
        input: trimmed,
        includedRegionCodes: ['cy'],
        languageCode: language,
      };
      if (sessionToken) {
        body.sessionToken = sessionToken;
      }

      const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
        },
        body: JSON.stringify(body),
      });

      if (res.ok) {
        const data = await res.json();
        const suggestions = (data?.suggestions || [])
          .filter((s: any) => s.placePrediction)
          .slice(0, 5)
          .map((s: any) => {
            const p = s.placePrediction;
            const fullText: string = p.text?.text || '';
            const mainText: string =
              p.structuredFormat?.mainText?.text || fullText;
            const secondaryText: string =
              p.structuredFormat?.secondaryText?.text || '';
            return {
              id: p.placeId,
              main_text: mainText,
              secondary_text: secondaryText,
              description: fullText.replace(
                /,\s*(Cyprus|Κύπρος|Кипр|Zypern|Chypre|Cipro|Cypr)$/i,
                ''
              ),
              source: 'google-new' as const,
            };
          });
        return suggestions;
      }
    } catch (err) {
      console.warn('Google Places API (New) failed, falling back to OSM:', err);
    }
  }

  return searchCyprusPlacesOsm(trimmed, language);
}

/**
 * Resolves exact coordinates for a Google Places API (New) placeId.
 */
export async function fetchGooglePlaceCoords(
  placeId: string,
  language: Language,
  sessionToken?: string
): Promise<{ coords: LatLng; label?: string } | null> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return null;

  try {
    const params = new URLSearchParams({ languageCode: language });
    if (sessionToken) params.set('sessionToken', sessionToken);

    const res = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?${params.toString()}`,
      {
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'location,formattedAddress,displayName',
        },
      }
    );

    if (res.ok) {
      const data = await res.json();
      if (data?.location && typeof data.location.latitude === 'number') {
        const addr: string | undefined = data.formattedAddress || data.displayName?.text;
        return {
          coords: {
            lat: data.location.latitude,
            lng: data.location.longitude,
          },
          label: addr
            ? addr.replace(/,\s*(Cyprus|Κύπρος|Кипр|Zypern|Chypre|Cipro|Cypr)$/i, '')
            : undefined,
        };
      }
    }
  } catch (err) {
    console.warn('Failed to fetch Google Place details:', err);
  }

  return null;
}

export async function searchCyprusPlacesOsm(
  query: string,
  language: Language
): Promise<PlaceSuggestion[]> {
  if (!query.trim() || query.trim().length < 2) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=cy&addressdetails=1&limit=5&accept-language=${encodeURIComponent(
      language
    )}&q=${encodeURIComponent(query.trim())}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const items: any[] = await res.json();
    return items.map((item) => {
      const displayName: string = (item.display_name || '').replace(
        /,\s*(Cyprus|Κύπρος|Кипр|Zypern|Chypre|Cipro|Cypr)$/i,
        ''
      );
      const parts = displayName.split(',').map((s: string) => s.trim());
      return {
        id: String(item.place_id),
        main_text: parts[0] || displayName,
        secondary_text: parts.slice(1, 3).join(', '),
        description: parts.slice(0, 3).join(', '),
        source: 'osm' as const,
        coords: { lat: parseFloat(item.lat), lng: parseFloat(item.lon) },
      };
    });
  } catch {
    return [];
  }
}

/**
 * Decodes Google's encoded polyline format into [lat, lng][] points.
 */
function decodeEncodedPolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

export interface RoadRouteResult {
  distanceKm: number;
  durationMin: number;
  usedFallbackEstimate: boolean;
  provider: 'google-routes' | 'osrm' | 'haversine';
  /** Polyline coordinates [lat, lng][] for rendering on either Google Maps or Leaflet */
  polylineLatLngs?: [number, number][];
}

/**
 * Calculates real driving distance, duration & route geometry:
 * 1. Google Routes API (New) when VITE_GOOGLE_MAPS_API_KEY is configured
 * 2. Free OSRM public router on Cyprus roads
 * 3. Haversine * 1.25 fallback if offline
 */
export async function calculateRoadRoute(from: LatLng, to: LatLng): Promise<RoadRouteResult> {
  const apiKey = getGoogleMapsApiKey();

  if (apiKey) {
    try {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: {
            location: { latLng: { latitude: from.lat, longitude: from.lng } },
          },
          destination: {
            location: { latLng: { latitude: to.lat, longitude: to.lng } },
          },
          travelMode: 'DRIVE',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const route = data?.routes?.[0];
        if (route && typeof route.distanceMeters === 'number') {
          const durationSec = parseInt(String(route.duration || '0').replace('s', ''), 10) || 0;
          const encoded = route.polyline?.encodedPolyline;
          return {
            distanceKm: route.distanceMeters / 1000,
            durationMin: durationSec / 60,
            usedFallbackEstimate: false,
            provider: 'google-routes',
            polylineLatLngs: encoded ? decodeEncodedPolyline(encoded) : undefined,
          };
        }
      }
    } catch (err) {
      console.warn('Google Routes API failed, falling back to OSRM:', err);
    }
  }

  // Free OSRM driving route on real Cyprus road network
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(osrmUrl);
    if (res.ok) {
      const data = await res.json();
      const route = data?.routes?.[0];
      if (route && typeof route.distance === 'number' && typeof route.duration === 'number') {
        const coords: [number, number][] = (route.geometry?.coordinates || []).map(
          ([lng, lat]: [number, number]) => [lat, lng]
        );
        return {
          distanceKm: route.distance / 1000,
          durationMin: route.duration / 60,
          usedFallbackEstimate: false,
          provider: 'osrm',
          polylineLatLngs: coords,
        };
      }
    }
  } catch (err) {
    console.warn('OSRM routing failed, falling back to road-factor estimate:', err);
  }

  const straightKm = haversineKm(from, to);
  const estimatedRoadKm = Math.max(1, straightKm * 1.25);
  const estimatedMin = Math.max(5, (estimatedRoadKm / 65) * 60);

  return {
    distanceKm: estimatedRoadKm,
    durationMin: estimatedMin,
    usedFallbackEstimate: true,
    provider: 'haversine',
  };
}

/**
 * Reverse-geocodes coordinates using Google Maps JS Geocoder (if loaded), or free Nominatim fallback.
 */
export async function reverseGeocode(coords: LatLng, language: Language): Promise<string> {
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const fallback = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;

  if (win?.google?.maps?.Geocoder) {
    try {
      const geocoder = new win.google.maps.Geocoder();
      const res = await new Promise<any>((resolve, reject) => {
        geocoder.geocode({ location: coords, language }, (results: any, status: string) => {
          if (status === 'OK' && results?.[0]) {
            resolve(results[0]);
          } else {
            reject(new Error(`Geocoder status: ${status}`));
          }
        });
      });

      const formatted: string = res.formatted_address || fallback;
      return formatted.replace(/,\s*(Cyprus|Кипр)$/i, '');
    } catch {
      // Fall through to Nominatim
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lng}&zoom=16&accept-language=${encodeURIComponent(
      language
    )}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (data?.display_name) {
        const clean = String(data.display_name).replace(
          /,\s*(Cyprus|Κύπρος|Кипр|Zypern|Chypre|Cipro|Cypr)$/i,
          ''
        );
        return clean
          .split(',')
          .slice(0, 3)
          .map((s) => s.trim())
          .join(', ');
      }
    }
  } catch {
    // Ignore and return coords
  }

  return fallback;
}
