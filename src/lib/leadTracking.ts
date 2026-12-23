import { Language } from './routing';

const TRAFFIC_SOURCE_KEY = 'cy_transfer_traffic_source_v1';

/**
 * Captures the visitor's initial traffic source (Google Ads gclid, UTM params, or external referrer)
 * once per browser session so internal navigation doesn't lose attribution.
 */
export function captureTrafficSource(): string {
  if (typeof window === 'undefined') return 'direct';

  try {
    const existing = sessionStorage.getItem(TRAFFIC_SOURCE_KEY);
    const params = new URLSearchParams(window.location.search);

    const gclid = params.get('gclid') || params.get('gbraid') || params.get('wbraid');
    const utmSource = params.get('utm_source');
    const utmMedium = params.get('utm_medium');
    const utmCampaign = params.get('utm_campaign');

    let detected: string | null = null;

    if (gclid) {
      detected = utmCampaign ? `google_ads (${utmCampaign})` : 'google_ads';
    } else if (utmSource) {
      const base = utmMedium ? `${utmSource}/${utmMedium}` : utmSource;
      detected = utmCampaign ? `${base} (${utmCampaign})` : base;
    } else if (!existing && document.referrer) {
      try {
        const refUrl = new URL(document.referrer);
        if (refUrl.hostname && refUrl.hostname !== window.location.hostname) {
          detected = refUrl.hostname.replace(/^www\./, '');
        }
      } catch {
        // Ignore malformed referrer
      }
    }

    if (detected) {
      sessionStorage.setItem(TRAFFIC_SOURCE_KEY, detected);
      return detected;
    }

    if (existing) {
      return existing;
    }

    sessionStorage.setItem(TRAFFIC_SOURCE_KEY, 'direct');
    return 'direct';
  } catch {
    return 'direct';
  }
}

export function getDeviceLabel(): 'Mobile' | 'Desktop' {
  if (typeof window === 'undefined') return 'Desktop';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return isMobileUa || window.innerWidth < 768 ? 'Mobile' : 'Desktop';
}

export function getLeadUrgencyLabel(dateStr?: string): string | null {
  if (!dateStr) return null;
  const tripDate = new Date(`${dateStr}T12:00:00`);
  if (isNaN(tripDate.getTime())) return null;

  const now = new Date();
  const diffDays = Math.round((tripDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays}d`;
}

/**
 * Builds a compact metadata suffix for the existing Comments column in Google Sheets Leads.
 * Example: "Lang: RU | Page: /ru/ | Source: google_ads | Mobile | In 3d"
 */
export function buildLeadMetaString(params: {
  language: Language;
  date?: string;
}): string {
  const parts: string[] = [];
  parts.push(`Lang: ${params.language.toUpperCase()}`);

  if (typeof window !== 'undefined') {
    parts.push(`Page: ${window.location.pathname || '/'}`);
  }

  parts.push(`Source: ${captureTrafficSource()}`);
  parts.push(getDeviceLabel());

  const urgency = getLeadUrgencyLabel(params.date);
  if (urgency) {
    parts.push(urgency);
  }

  return parts.join(' | ');
}
