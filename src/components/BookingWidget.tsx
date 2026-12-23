import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  Calendar,
  Clock,
  Users,
  Search,
  CarFront,
  Loader2,
  Route,
  AlertTriangle,
  MessageCircle,
  Moon,
} from 'lucide-react';
import { vehicles } from '../data/pricing';
import { useLanguage } from '../i18n/LanguageContext';
import { useData } from '../context/DataContext';
import { getGoogleScriptUrl, safeFetchGoogleScript } from '../lib/utils';
import { handleInvalid } from '../lib/formUtils';
import { calculateNightSurcharge } from '../lib/dateUtils';
import { buildLeadMetaString } from '../lib/leadTracking';
import { WHATSAPP_NUMBER } from '../config';
import { LANGUAGE_LABELS } from '../lib/routing';
import {
  SelectedLocation,
  RouteEvaluationResult,
  buildPresetSelectedLocation,
  evaluateTransferRoute,
  getGoogleMapsRouteLink,
} from '../lib/geoPricing';
import { calculateRoadRoute, loadGoogleMapsApi, loadLeaflet } from '../lib/googleMaps';
import LocationPickerInput from './LocationPickerInput';

const CheckoutModal = lazy(() => import('./CheckoutModal'));

interface BookingWidgetProps {
  defaultFrom?: string;
  defaultTo?: string;
}

export default function BookingWidget({
  defaultFrom = '',
  defaultTo = '',
}: BookingWidgetProps) {
  const { language, t } = useLanguage();
  const isRu = language === 'ru';
  const { routes, getBasePrice, isTimeBlocked } = useData();

  const [fromLoc, setFromLoc] = useState<SelectedLocation | null>(() =>
    defaultFrom ? buildPresetSelectedLocation(defaultFrom, language) : null
  );
  const [toLoc, setToLoc] = useState<SelectedLocation | null>(() =>
    defaultTo ? buildPresetSelectedLocation(defaultTo, language) : null
  );
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [returnTime, setReturnTime] = useState('');
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [pax, setPax] = useState('1');
  const [dateFocused, setDateFocused] = useState(false);
  const [returnDateFocused, setReturnDateFocused] = useState(false);

  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [evaluation, setEvaluation] = useState<RouteEvaluationResult | null>(null);
  const [routePolyline, setRoutePolyline] = useState<[number, number][] | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<any>(null);
  const [timeError, setTimeError] = useState('');

  const previewMapRef = useRef<HTMLDivElement>(null);

  // Load Google Maps JS API client-side if VITE_GOOGLE_MAPS_API_KEY is configured
  useEffect(() => {
    let cancelled = false;
    loadGoogleMapsApi()
      .then(() => {
        if (!cancelled) {
          setMapsReady(true);
          setMapsError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setMapsReady(false);
          setMapsError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync defaultFrom / defaultTo when navigating between route/hub pages
  useEffect(() => {
    if (defaultFrom) {
      setFromLoc(buildPresetSelectedLocation(defaultFrom, language));
    }
    if (defaultTo) {
      setToLoc(buildPresetSelectedLocation(defaultTo, language));
    }
    setShowResults(false);
  }, [defaultFrom, defaultTo]);

  // Keep preset location labels synced when user switches language
  useEffect(() => {
    setFromLoc((prev) =>
      prev?.presetId ? buildPresetSelectedLocation(prev.presetId, language) || prev : prev
    );
    setToLoc((prev) =>
      prev?.presetId ? buildPresetSelectedLocation(prev.presetId, language) || prev : prev
    );
  }, [language]);

  const nightSurcharge = calculateNightSurcharge(time, isRoundTrip, returnTime);
  const nightFee = nightSurcharge.totalNightFee;

  // Render route preview map (Google Maps Polyline when key is active, Leaflet/OSM fallback otherwise)
  useEffect(() => {
    const win = window as any;
    if (
      !showResults ||
      !evaluation?.available ||
      !previewMapRef.current ||
      !routePolyline ||
      routePolyline.length < 2
    ) {
      return;
    }

    if (mapsReady && win?.google?.maps?.Map) {
      const path = routePolyline.map(([lat, lng]) => ({ lat, lng }));
      const map = new win.google.maps.Map(previewMapRef.current, {
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });

      new win.google.maps.Polyline({
        path,
        strokeColor: '#000000',
        strokeWeight: 5,
        strokeOpacity: 0.9,
        map,
      });

      new win.google.maps.Marker({ position: path[0], map, label: 'A' });
      new win.google.maps.Marker({ position: path[path.length - 1], map, label: 'B' });

      const bounds = new win.google.maps.LatLngBounds();
      path.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, 32);
      return;
    }

    let cancelled = false;
    let leafletMap: any = null;

    loadLeaflet()
      .then((L) => {
        if (cancelled || !previewMapRef.current) return;
        leafletMap = L.map(previewMapRef.current, {
          scrollWheelZoom: false,
        });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 18,
        }).addTo(leafletMap);

        const line = L.polyline(routePolyline, {
          color: '#000000',
          weight: 5,
          opacity: 0.9,
        }).addTo(leafletMap);

        L.marker(routePolyline[0]).addTo(leafletMap);
        L.marker(routePolyline[routePolyline.length - 1]).addTo(leafletMap);
        leafletMap.fitBounds(line.getBounds(), { padding: [24, 24] });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (leafletMap) leafletMap.remove();
    };
  }, [showResults, evaluation, mapsReady, routePolyline]);

  const isFixedRouteDisabled = (fromId: string, toId: string): boolean => {
    const dynamicRoute = routes.find(
      (r) => (r.from === fromId && r.to === toId) || (r.from === toId && r.to === fromId)
    );
    return dynamicRoute ? !dynamicRoute.available : false;
  };

  const todayIso = new Date().toISOString().split('T')[0];
  const maxYear = new Date().getFullYear() + 2;
  const maxDateIso = `${maxYear}-12-31`;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setTimeError('');

    if (!fromLoc || !toLoc) {
      setTimeError(
        isRu
          ? 'Пожалуйста, выберите пункты отправления и назначения из списка или на карте.'
          : 'Please select both pickup and dropoff locations from the list or on the map.'
      );
      return;
    }

    if (date && time) {
      const yearPart = Number(date.split('-')[0]);
      const selectedDateTime = new Date(`${date}T${time}`);
      const minAllowedTime = new Date();
      minAllowedTime.setHours(minAllowedTime.getHours() + 18);

      if (
        isNaN(selectedDateTime.getTime()) ||
        yearPart < new Date().getFullYear() ||
        yearPart > maxYear
      ) {
        setTimeError(
          isRu
            ? 'Пожалуйста, укажите корректную дату поездки.'
            : 'Please enter a valid pickup date.'
        );
        return;
      }

      if (selectedDateTime < minAllowedTime) {
        setTimeError(t('booking.min18hError'));
        return;
      }
    }

    if (isTimeBlocked(date, time)) {
      setTimeError(t('booking.timeUnavailable'));
      return;
    }

    if (isRoundTrip && returnDate && returnTime) {
      const returnYearPart = Number(returnDate.split('-')[0]);
      const selectedReturnDateTime = new Date(`${returnDate}T${returnTime}`);
      const minAllowedReturnTime = new Date();
      minAllowedReturnTime.setHours(minAllowedReturnTime.getHours() + 18);

      if (
        isNaN(selectedReturnDateTime.getTime()) ||
        returnYearPart < new Date().getFullYear() ||
        returnYearPart > maxYear
      ) {
        setTimeError(
          isRu
            ? 'Пожалуйста, укажите корректную дату обратного трансфера.'
            : 'Please enter a valid return date.'
        );
        return;
      }

      if (selectedReturnDateTime < minAllowedReturnTime) {
        setTimeError(t('booking.returnMin18hError'));
        return;
      }

      if (isTimeBlocked(returnDate, returnTime)) {
        setTimeError(t('booking.returnTimeUnavailable'));
        return;
      }
    }

    setIsCalculating(true);
    setShowResults(false);
    setRoutePolyline(null);

    try {
      const road = await calculateRoadRoute(fromLoc.coords, toLoc.coords);
      setRoutePolyline(road.polylineLatLngs || null);

      const result = evaluateTransferRoute({
        from: fromLoc,
        to: toLoc,
        roadDistanceKm: road.distanceKm,
        durationMin: road.durationMin,
        usedFallbackEstimate: road.usedFallbackEstimate,
        getFixedPrice: getBasePrice,
        isFixedRouteDisabled,
      });

      setEvaluation(result);
      setShowResults(true);

      const GOOGLE_SCRIPT_URL = getGoogleScriptUrl();
      const routeUrl = getGoogleMapsRouteLink(fromLoc.coords, toLoc.coords);
      const leadMeta = buildLeadMetaString({ language, date });
      safeFetchGoogleScript(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        body: {
          action: 'log_lead',
          status: result.available ? 'Searched Route' : `Blocked Route (${result.reason})`,
          pickup: fromLoc.label,
          dropoff: toLoc.label,
          date,
          time,
          passengers: pax,
          price: result.priceEur ?? 0,
          comments: `RoundTrip: ${isRoundTrip} | ${result.distanceKm} km, ${result.durationMin} min | Source: ${result.pricingSource} | ${leadMeta} | Map: ${routeUrl}`,
        },
      }).catch(() => {});
    } finally {
      setIsCalculating(false);
    }
  };

  const getPaxText = (n: number) => {
    if (language === 'ru') {
      if (n === 1 || n === 21) return t('booking.passenger1');
      if ([2, 3, 4, 22, 23, 24].includes(n)) return t('booking.passenger2');
      return t('booking.passenger5');
    }
    return n === 1 ? t('booking.passenger1') : t('booking.passenger2');
  };

  const calculateBaseFare = (basePrice: number) => {
    return isRoundTrip ? Math.round(basePrice * 2 * 0.9) : basePrice;
  };

  const calculateTotalPrice = (basePrice: number) => {
    return calculateBaseFare(basePrice) + nightFee;
  };

  const calculateOriginalPrice = (basePrice: number) => {
    return (isRoundTrip ? basePrice * 2 : basePrice) + nightFee;
  };

  const getUnavailableMessage = (evalRes: RouteEvaluationResult): string => {
    if (evalRes.reason === 'same_location') {
      return t('booking.sameLocation');
    }
    if (
      evalRes.reason === 'outside_service_area_from' ||
      evalRes.reason === 'outside_service_area_to'
    ) {
      return isRu
        ? 'К сожалению, мы не выполняем поездки на территорию Северного Кипра и за пределы Республики Кипр.'
        : 'Unfortunately, we do not operate transfers to Northern Cyprus or outside the Republic of Cyprus.';
    }
    if (evalRes.reason === 'too_far_from_limassol') {
      return isRu
        ? 'Наш автопарк базируется в Лимассоле, поэтому короткие локальные поездки в других регионах недоступны для онлайн-бронирования. Вы можете заказать трансфер из/в аэропорты, поездки с участием Лимассола или межгород. Для индивидуального запроса напишите нам в WhatsApp.'
        : 'Our fleet is based in Limassol, so short local trips in other regions are not available for online booking. Airport transfers, Limassol-area trips, and intercity routes are available. Contact us on WhatsApp for a custom quote.';
    }
    return t('booking.noOptions');
  };

  return (
    <div className="w-full max-w-5xl mx-auto bg-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] overflow-visible relative">
      <div className="absolute inset-0 bg-[radial-gradient(#e5e7eb_2px,transparent_2px)] [background-size:16px_16px] opacity-50 pointer-events-none" />

      <div className="p-6 md:p-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl md:text-3xl font-black text-black tracking-tight uppercase bg-yellow-400 px-4 py-1 border-2 border-black transform -rotate-1">
              {t('booking.title')}
            </h2>
            <span className="px-3 py-1 bg-black text-white text-xs font-black uppercase tracking-wider border-2 border-black">
              {t('booking.roundTripTag')}
            </span>
          </div>

          <div className="flex bg-white p-1 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] w-fit">
            <button
              type="button"
              onClick={() => setIsRoundTrip(false)}
              className={`px-4 py-1.5 text-sm font-black uppercase transition-colors ${
                !isRoundTrip
                  ? 'bg-yellow-400 text-black border-2 border-black'
                  : 'text-gray-600 hover:text-black'
              }`}
            >
              {t('booking.oneWay')}
            </button>
            <button
              type="button"
              onClick={() => setIsRoundTrip(true)}
              className={`px-4 py-1.5 text-sm font-black uppercase transition-colors ${
                isRoundTrip
                  ? 'bg-yellow-400 text-black border-2 border-black'
                  : 'text-gray-600 hover:text-black'
              }`}
            >
              {t('booking.roundTrip')}
            </button>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 bg-yellow-100 border-2 border-black text-black font-bold text-sm flex items-start gap-3">
            <Clock className="w-5 h-5 shrink-0 text-black mt-0.5" />
            <p>{t('booking.notice24h')}</p>
          </div>
          <div className="p-3.5 bg-amber-50 border-2 border-black text-black font-bold text-sm flex items-start gap-3">
            <Moon className="w-5 h-5 shrink-0 text-black mt-0.5" />
            <p>{t('booking.nightTariffNotice')}</p>
          </div>
        </div>

        <form
          onSubmit={handleSearch}
          onInvalid={handleInvalid}
          className="grid grid-cols-1 md:grid-cols-5 gap-4"
        >
          <div className="md:col-span-2">
            <LocationPickerInput
              label={t('booking.from')}
              placeholder={t('booking.selectPickup')}
              value={fromLoc}
              onChange={(loc) => {
                setFromLoc(loc);
                setShowResults(false);
              }}
              language={language}
              mapsReady={mapsReady}
              mapsError={mapsError}
            />
          </div>

          <div className="md:col-span-2">
            <LocationPickerInput
              label={t('booking.to')}
              placeholder={t('booking.selectDropoff')}
              value={toLoc}
              onChange={(loc) => {
                setToLoc(loc);
                setShowResults(false);
              }}
              language={language}
              mapsReady={mapsReady}
              mapsError={mapsError}
            />
          </div>

          <div className="relative">
            <label className="block text-xs font-black text-black uppercase tracking-wider mb-2">
              {t('booking.passengers')}
            </label>
            <div className="relative">
              <Users className="absolute left-4 top-1/2 -translate-y-1/2 text-black w-5 h-5" />
              <select
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                className="brutal-input w-full pl-12 pr-4 h-14 appearance-none text-base bg-white"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n} {getPaxText(n)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="relative md:col-span-2">
            <label className="block text-xs font-black text-black uppercase tracking-wider mb-2">
              {t('booking.date')}
            </label>
            <div className="relative">
              <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-black w-5 h-5" />
              <input
                type={dateFocused || date ? 'date' : 'text'}
                placeholder="DD/MM/YYYY"
                min={todayIso}
                max={maxDateIso}
                onFocus={() => setDateFocused(true)}
                onBlur={() => setDateFocused(false)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="brutal-input w-full pl-12 pr-4 h-14 text-base bg-white"
                required
              />
            </div>
          </div>

          <div className="relative md:col-span-2">
            <label className="block text-xs font-black text-black uppercase tracking-wider mb-2">
              {t('booking.time')}
            </label>
            <div className="relative">
              <Clock className="absolute left-4 top-1/2 -translate-y-1/2 text-black w-5 h-5" />
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="brutal-input w-full pl-12 pr-4 h-14 text-base bg-white"
                required
                lang={LANGUAGE_LABELS[language].bcp47}
              />
            </div>
          </div>

          {isRoundTrip && (
            <>
              <div className="relative md:col-span-2">
                <label className="block text-xs font-black text-black uppercase tracking-wider mb-2">
                  {t('booking.returnDate')}
                </label>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-black w-5 h-5" />
                  <input
                    type={returnDateFocused || returnDate ? 'date' : 'text'}
                    placeholder="DD/MM/YYYY"
                    min={date || todayIso}
                    max={maxDateIso}
                    onFocus={() => setReturnDateFocused(true)}
                    onBlur={() => setReturnDateFocused(false)}
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="brutal-input w-full pl-12 pr-4 h-14 text-base bg-white"
                    required={isRoundTrip}
                  />
                </div>
              </div>

              <div className="relative md:col-span-2">
                <label className="block text-xs font-black text-black uppercase tracking-wider mb-2">
                  {t('booking.returnTime')}
                </label>
                <div className="relative">
                  <Clock className="absolute left-4 top-1/2 -translate-y-1/2 text-black w-5 h-5" />
                  <input
                    type="time"
                    value={returnTime}
                    onChange={(e) => setReturnTime(e.target.value)}
                    className="brutal-input w-full pl-12 pr-4 h-14 text-base bg-white"
                    required={isRoundTrip}
                    lang={LANGUAGE_LABELS[language].bcp47}
                  />
                </div>
              </div>
            </>
          )}

          <div className="relative flex items-end md:col-span-1">
            <button
              type="submit"
              disabled={isCalculating}
              className="brutal-btn w-full h-14 px-4 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isCalculating ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Search className="w-5 h-5" />
              )}
              <span>{t('booking.search')}</span>
            </button>
          </div>

          {timeError && (
            <div className="md:col-span-5 text-red-600 bg-red-100 border-2 border-red-600 p-2.5 text-sm mt-1 font-bold shadow-[2px_2px_0px_0px_rgba(220,38,38,1)]">
              {timeError}
            </div>
          )}
        </form>
      </div>

      {showResults && evaluation && (
        <div className="bg-gray-50 border-t-4 border-black p-6 md:p-8 relative z-10">
          {!evaluation.available || evaluation.priceEur === null ? (
            <div className="p-6 text-center text-black font-bold border-2 border-black bg-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-red-100 border-2 border-black">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
              <p className="max-w-2xl mx-auto text-sm sm:text-base">
                {getUnavailableMessage(evaluation)}
              </p>
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (!fromLoc || !toLoc) return;
                  const GOOGLE_SCRIPT_URL = getGoogleScriptUrl();
                  const routeUrl = getGoogleMapsRouteLink(fromLoc.coords, toLoc.coords);
                  const leadMeta = buildLeadMetaString({ language, date });
                  safeFetchGoogleScript(GOOGLE_SCRIPT_URL, {
                    method: 'POST',
                    body: {
                      action: 'log_lead',
                      status: `WhatsApp Click (${evaluation.reason})`,
                      pickup: fromLoc.label,
                      dropoff: toLoc.label,
                      date,
                      time,
                      passengers: pax,
                      price: 0,
                      comments: `${leadMeta} | Map: ${routeUrl}`,
                    },
                  }).catch(() => {});
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#25D366] text-white border-2 border-black font-black uppercase text-xs shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:translate-y-0.5 transition-all"
              >
                <MessageCircle className="w-4 h-4" />
                <span>
                  {isRu ? 'Запросить расчёт в WhatsApp' : 'Request custom quote on WhatsApp'}
                </span>
              </a>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-2xl font-black text-black uppercase tracking-tight">
                  {t('booking.results')}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                  <span className="inline-flex items-center gap-1.5 bg-white border-2 border-black px-3 py-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
                    <Route className="w-4 h-4" />
                    ~{Math.round(evaluation.distanceKm)} {isRu ? 'км' : 'km'} · ~
                    {Math.round(evaluation.durationMin)} {isRu ? 'мин' : 'min'}
                  </span>
                  <span
                    className={`border-2 border-black px-3 py-1 uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] ${
                      evaluation.pricingSource === 'fixed'
                        ? 'bg-green-300 text-black'
                        : 'bg-yellow-300 text-black'
                    }`}
                  >
                    {evaluation.pricingSource === 'fixed'
                      ? isRu
                        ? 'Фикс. тариф'
                        : 'Fixed rate'
                      : isRu
                      ? 'Расчёт по маршруту'
                      : 'Route-based rate'}
                  </span>
                </div>
              </div>

              {routePolyline && routePolyline.length > 1 && (
                <div className="border-4 border-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] overflow-hidden bg-white">
                  <div ref={previewMapRef} className="w-full h-56 sm:h-64 z-0" />
                </div>
              )}

              {vehicles
                .filter((v) => v.pax >= parseInt(pax, 10))
                .map((vehicle) => {
                  const vehiclePrice = Math.round(evaluation.priceEur! * vehicle.multiplier);
                  const totalPrice = calculateTotalPrice(vehiclePrice);
                  const originalPrice = calculateOriginalPrice(vehiclePrice);

                  return (
                    <div
                      key={vehicle.id}
                      className="brutal-card bg-white p-4 md:p-6 flex flex-col md:flex-row items-center gap-6"
                    >
                      <div className="w-full md:w-48 h-32 border-4 border-black overflow-hidden shrink-0 bg-gray-100 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
                        <img
                          src={vehicle.image}
                          alt={vehicle.name[language] || vehicle.name.en}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 w-full">
                        <div className="flex justify-between items-start mb-2 gap-4">
                          <div>
                            <h4 className="text-xl font-black text-black uppercase">
                              {vehicle.name[language] || vehicle.name.en}
                            </h4>
                            <p className="text-gray-600 font-bold text-sm">
                              {vehicle.description[language] || vehicle.description.en}
                            </p>
                          </div>
                          <div className="text-right bg-yellow-400 border-2 border-black px-3 py-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] transform rotate-2 shrink-0">
                            {isRoundTrip && (
                              <div className="text-sm text-black line-through mb-0.5 font-bold">
                                €{originalPrice}
                              </div>
                            )}
                            <div className="text-2xl font-black text-black">€{totalPrice}</div>
                            <div className="text-xs text-black font-bold uppercase">
                              {t('booking.perVehicle')}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-3 text-sm text-black font-bold mb-6">
                          <div className="flex items-center gap-1 bg-white border-2 border-black px-2 py-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
                            <Users className="w-4 h-4" />
                            <span>{t('booking.upToPax', { n: vehicle.pax })}</span>
                          </div>
                          <div className="flex items-center gap-1 bg-white border-2 border-black px-2 py-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
                            <CarFront className="w-4 h-4" />
                            <span>{t('booking.upToBags', { n: vehicle.bags })}</span>
                          </div>
                          {nightFee > 0 && (
                            <div className="flex items-center gap-1 bg-indigo-100 border-2 border-black px-2 py-1 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
                              <Moon className="w-4 h-4" />
                              <span>+€{nightFee}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVehicle(vehicle);
                              setIsCheckoutOpen(true);
                            }}
                            className="brutal-btn px-8 py-2 text-lg uppercase"
                          >
                            {t('booking.book')}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {selectedVehicle && fromLoc && toLoc && evaluation?.priceEur && (
        <Suspense fallback={null}>
          <CheckoutModal
            isOpen={isCheckoutOpen}
            onClose={() => setIsCheckoutOpen(false)}
            bookingData={{
              from: fromLoc.presetId || 'custom-map',
              to: toLoc.presetId || 'custom-map',
              fromName: fromLoc.label,
              toName: toLoc.label,
              routeMapUrl: getGoogleMapsRouteLink(fromLoc.coords, toLoc.coords),
              date,
              time,
              pax,
              isRoundTrip,
              returnDate,
              returnTime,
              nightFee,
              nightLegsCount: nightSurcharge.legsCount,
            }}
            price={calculateTotalPrice(Math.round(evaluation.priceEur * selectedVehicle.multiplier))}
            baseFare={calculateBaseFare(Math.round(evaluation.priceEur * selectedVehicle.multiplier))}
            nightFee={nightFee}
            nightLegsCount={nightSurcharge.legsCount}
            vehicleName={selectedVehicle.name[language] || selectedVehicle.name.en}
          />
        </Suspense>
      )}
    </div>
  );
}
