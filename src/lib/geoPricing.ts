import { locations } from '../data/pricing';
import { Language } from './routing';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface SelectedLocation {
  /** Preset ID from pricing.ts if matched/chosen from preset list, otherwise null */
  presetId: string | null;
  /** Human-readable name / address */
  label: string;
  /** Exact coordinates */
  coords: LatLng;
  /** Optional Google Place ID */
  placeId?: string;
}

export interface PresetGeoZone {
  id: string;
  coords: LatLng;
  /** Radius in km within which a custom pin snaps to this fixed-price hub */
  snapRadiusKm: number;
}

// Driver home base: Limassol center
export const LIMASSOL_BASE: LatLng = { lat: 34.6851, lng: 33.0442 };

export const PRESET_GEO_ZONES: PresetGeoZone[] = [
  { id: 'lca', coords: { lat: 34.8751, lng: 33.6249 }, snapRadiusKm: 3.5 },
  { id: 'pfo', coords: { lat: 34.7180, lng: 32.4857 }, snapRadiusKm: 3.5 },
  { id: 'ayia-napa', coords: { lat: 34.9889, lng: 33.9985 }, snapRadiusKm: 4.5 },
  { id: 'protaras', coords: { lat: 35.0125, lng: 34.0583 }, snapRadiusKm: 4.5 },
  { id: 'limassol', coords: { lat: 34.6851, lng: 33.0442 }, snapRadiusKm: 8.0 },
  { id: 'larnaca-city', coords: { lat: 34.9167, lng: 33.6333 }, snapRadiusKm: 5.5 },
  { id: 'paphos-city', coords: { lat: 34.7720, lng: 32.4297 }, snapRadiusKm: 5.5 },
  { id: 'nicosia', coords: { lat: 35.1667, lng: 33.3667 }, snapRadiusKm: 6.0 },
  { id: 'coral-bay', coords: { lat: 34.8555, lng: 32.3690 }, snapRadiusKm: 3.0 },
  { id: 'peyia', coords: { lat: 34.8833, lng: 32.3833 }, snapRadiusKm: 3.5 },
  { id: 'polis', coords: { lat: 35.0355, lng: 32.4258 }, snapRadiusKm: 5.0 },
];

/**
 * Polygon of the Republic of Cyprus (government-controlled southern territory),
 * strictly excluding Northern Cyprus (TRNC) and the UN Buffer Zone.
 */
export const SOUTH_CYPRUS_POLYGON: LatLng[] = [
  { lat: 35.080, lng: 32.260 },
  { lat: 35.190, lng: 32.650 },
  { lat: 35.180, lng: 32.730 },
  { lat: 35.145, lng: 32.850 },
  { lat: 35.145, lng: 32.980 },
  { lat: 35.150, lng: 33.120 },
  { lat: 35.165, lng: 33.240 },
  { lat: 35.176, lng: 33.350 },
  { lat: 35.174, lng: 33.390 },
  { lat: 35.145, lng: 33.460 },
  { lat: 35.075, lng: 33.565 },
  { lat: 35.020, lng: 33.695 },
  { lat: 35.030, lng: 33.790 },
  { lat: 35.070, lng: 33.910 },
  { lat: 35.072, lng: 33.980 },
  { lat: 35.050, lng: 34.065 },
  { lat: 34.960, lng: 34.105 },
  { lat: 34.940, lng: 33.950 },
  { lat: 34.950, lng: 33.750 },
  { lat: 34.810, lng: 33.650 },
  { lat: 34.700, lng: 33.350 },
  { lat: 34.550, lng: 33.030 },
  { lat: 34.630, lng: 32.780 },
  { lat: 34.680, lng: 32.480 },
  { lat: 34.750, lng: 32.380 },
  { lat: 34.890, lng: 32.300 },
  { lat: 35.080, lng: 32.260 },
];

export function isInServiceArea(point: LatLng): boolean {
  const { lat: y, lng: x } = point;
  let inside = false;
  const poly = SOUTH_CYPRUS_POLYGON;

  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lng;
    const yi = poly[i].lat;
    const xj = poly[j].lng;
    const yj = poly[j].lat;

    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }

  return inside;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function matchPresetHub(coords: LatLng): string | null {
  let bestId: string | null = null;
  let bestDist = Infinity;

  for (const zone of PRESET_GEO_ZONES) {
    const dist = haversineKm(coords, zone.coords);
    if (dist <= zone.snapRadiusKm && dist < bestDist) {
      bestDist = dist;
      bestId = zone.id;
    }
  }
  return bestId;
}

export function getPresetLocationCoords(presetId: string): LatLng | null {
  return PRESET_GEO_ZONES.find((z) => z.id === presetId)?.coords || null;
}

export function buildPresetSelectedLocation(
  presetId: string,
  language: Language
): SelectedLocation | null {
  const loc = locations.find((l) => l.id === presetId);
  const coords = getPresetLocationCoords(presetId);
  if (!loc || !coords) return null;
  return {
    presetId,
    label: loc.name[language] || loc.name.en,
    coords,
  };
}

export interface DynamicPricingConfig {
  baseFeeEur: number;
  ratePerKmEur: number;
  minPriceNearLimassolEur: number;
  minPriceRemoteEur: number;
  limassolRadiusKm: number;
  corridorMaxDetourKm: number;
  corridorMinTripKm: number;
  remoteMinEfficiency: number;
  remoteMinTripKm: number;
}

// Calibrated closely to live €70 (LCA/PFO <-> Limassol ~68km) & €135 (cross-island ~135km) rates
export const DEFAULT_PRICING_CONFIG: DynamicPricingConfig = {
  baseFeeEur: 5,
  ratePerKmEur: 0.92,
  minPriceNearLimassolEur: 25,
  minPriceRemoteEur: 35,
  limassolRadiusKm: 28,
  corridorMaxDetourKm: 24,
  corridorMinTripKm: 40,
  remoteMinEfficiency: 0.42,
  remoteMinTripKm: 75,
};

export type AvailabilityReason =
  | 'ok_fixed'
  | 'ok_near_limassol'
  | 'ok_passes_limassol'
  | 'ok_long_distance'
  | 'same_location'
  | 'outside_service_area_from'
  | 'outside_service_area_to'
  | 'route_disabled_in_sheet'
  | 'too_far_from_limassol';

export interface RouteEvaluationResult {
  available: boolean;
  priceEur: number | null;
  pricingSource: 'fixed' | 'dynamic' | 'none';
  reason: AvailabilityReason;
  distanceKm: number;
  durationMin: number;
  usedFallbackEstimate: boolean;
  debug: {
    fromHubId: string | null;
    toHubId: string | null;
    distFromLimassolKm: number;
    distToLimassolKm: number;
    corridorDetourKm: number;
    efficiencyRatio: number;
    avgSpeedKmh: number;
    mountainSurchargeEur: number;
  };
}

export function evaluateTransferRoute(params: {
  from: SelectedLocation;
  to: SelectedLocation;
  roadDistanceKm: number;
  durationMin: number;
  usedFallbackEstimate: boolean;
  getFixedPrice: (fromId: string, toId: string) => number | null;
  isFixedRouteDisabled?: (fromId: string, toId: string) => boolean;
  config?: DynamicPricingConfig;
}): RouteEvaluationResult {
  const {
    from,
    to,
    roadDistanceKm,
    durationMin,
    usedFallbackEstimate,
    getFixedPrice,
    isFixedRouteDisabled,
    config = DEFAULT_PRICING_CONFIG,
  } = params;

  const fromHubId = from.presetId || matchPresetHub(from.coords);
  const toHubId = to.presetId || matchPresetHub(to.coords);

  const distFromLimassolKm = haversineKm(LIMASSOL_BASE, from.coords);
  const distToLimassolKm = haversineKm(LIMASSOL_BASE, to.coords);
  const straightAB = haversineKm(from.coords, to.coords);
  const corridorDetourKm = Math.max(0, distFromLimassolKm + distToLimassolKm - straightAB);
  const totalDrivingKm = distFromLimassolKm + roadDistanceKm + distToLimassolKm;
  const efficiencyRatio = totalDrivingKm > 0 ? roadDistanceKm / totalDrivingKm : 0;
  const avgSpeedKmh = durationMin > 0 ? roadDistanceKm / (durationMin / 60) : 60;

  const baseDebug = {
    fromHubId,
    toHubId,
    distFromLimassolKm: Math.round(distFromLimassolKm * 10) / 10,
    distToLimassolKm: Math.round(distToLimassolKm * 10) / 10,
    corridorDetourKm: Math.round(corridorDetourKm * 10) / 10,
    efficiencyRatio: Math.round(efficiencyRatio * 100) / 100,
    avgSpeedKmh: Math.round(avgSpeedKmh),
    mountainSurchargeEur: 0,
  };

  if (!isInServiceArea(from.coords)) {
    return {
      available: false,
      priceEur: null,
      pricingSource: 'none',
      reason: 'outside_service_area_from',
      distanceKm: roadDistanceKm,
      durationMin,
      usedFallbackEstimate,
      debug: baseDebug,
    };
  }
  if (!isInServiceArea(to.coords)) {
    return {
      available: false,
      priceEur: null,
      pricingSource: 'none',
      reason: 'outside_service_area_to',
      distanceKm: roadDistanceKm,
      durationMin,
      usedFallbackEstimate,
      debug: baseDebug,
    };
  }

  if (
    (fromHubId && toHubId && fromHubId === toHubId && straightAB < 2) ||
    straightAB < 1.5 ||
    roadDistanceKm < 2
  ) {
    return {
      available: false,
      priceEur: null,
      pricingSource: 'none',
      reason: 'same_location',
      distanceKm: roadDistanceKm,
      durationMin,
      usedFallbackEstimate,
      debug: baseDebug,
    };
  }

  if (fromHubId && toHubId && fromHubId !== toHubId) {
    if (isFixedRouteDisabled && isFixedRouteDisabled(fromHubId, toHubId)) {
      return {
        available: false,
        priceEur: null,
        pricingSource: 'none',
        reason: 'route_disabled_in_sheet',
        distanceKm: roadDistanceKm,
        durationMin,
        usedFallbackEstimate,
        debug: baseDebug,
      };
    }

    const fixedPrice = getFixedPrice(fromHubId, toHubId);
    if (fixedPrice !== null) {
      return {
        available: true,
        priceEur: fixedPrice,
        pricingSource: 'fixed',
        reason: 'ok_fixed',
        distanceKm: Math.round(roadDistanceKm * 10) / 10,
        durationMin: Math.round(durationMin),
        usedFallbackEstimate,
        debug: baseDebug,
      };
    }
  }

  const nearLimassol =
    distFromLimassolKm <= config.limassolRadiusKm ||
    distToLimassolKm <= config.limassolRadiusKm;

  const passesThroughLimassol =
    corridorDetourKm <= config.corridorMaxDetourKm &&
    roadDistanceKm >= config.corridorMinTripKm;

  const longDistanceEfficient =
    roadDistanceKm >= config.remoteMinTripKm &&
    efficiencyRatio >= config.remoteMinEfficiency;

  let okReason: AvailabilityReason | null = null;
  if (nearLimassol) {
    okReason = 'ok_near_limassol';
  } else if (passesThroughLimassol) {
    okReason = 'ok_passes_limassol';
  } else if (longDistanceEfficient) {
    okReason = 'ok_long_distance';
  }

  if (!okReason) {
    return {
      available: false,
      priceEur: null,
      pricingSource: 'none',
      reason: 'too_far_from_limassol',
      distanceKm: roadDistanceKm,
      durationMin,
      usedFallbackEstimate,
      debug: baseDebug,
    };
  }

  let mountainSurchargeEur = 0;
  if (roadDistanceKm > 15 && avgSpeedKmh < 42) {
    const normalDurationMin = (roadDistanceKm / 55) * 60;
    const extraMinutes = Math.max(0, durationMin - normalDurationMin);
    mountainSurchargeEur = Math.round(extraMinutes * 0.35);
  }

  const rawPrice = config.baseFeeEur + roadDistanceKm * config.ratePerKmEur + mountainSurchargeEur;
  const minPrice = nearLimassol ? config.minPriceNearLimassolEur : config.minPriceRemoteEur;
  const roundedPrice = Math.max(minPrice, Math.round(rawPrice / 5) * 5);

  return {
    available: true,
    priceEur: roundedPrice,
    pricingSource: 'dynamic',
    reason: okReason,
    distanceKm: Math.round(roadDistanceKm * 10) / 10,
    durationMin: Math.round(durationMin),
    usedFallbackEstimate,
    debug: {
      ...baseDebug,
      mountainSurchargeEur,
    },
  };
}

export function getGoogleMapsLink(coords: LatLng): string {
  return `https://maps.google.com/?q=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`;
}

export function getGoogleMapsRouteLink(from: LatLng, to: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${from.lat.toFixed(6)},${from.lng.toFixed(6)}&destination=${to.lat.toFixed(6)},${to.lng.toFixed(6)}&travelmode=driving`;
}
