import React, { useState, useEffect } from 'react';
import {
  FlaskConical,
  KeyRound,
  CheckCircle2,
  XCircle,
  MapPin,
  Info,
  ArrowLeft,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { buildLocalizedPath } from '../lib/routing';
import {
  SelectedLocation,
  RouteEvaluationResult,
  DEFAULT_PRICING_CONFIG,
  buildPresetSelectedLocation,
} from '../lib/geoPricing';
import {
  getGoogleMapsApiKey,
  setCustomGoogleMapsApiKey,
  loadGoogleMapsApi,
} from '../lib/googleMaps';
import MapBookingWidget from './MapBookingWidget';

interface TestScenario {
  id: string;
  titleRu: string;
  titleEn: string;
  expected: 'allow' | 'block';
  from: SelectedLocation;
  to: SelectedLocation;
}

export default function MapTestPage() {
  const { language } = useLanguage();
  const isRu = language === 'ru';
  const [apiKeyInput, setApiKeyInput] = useState(getGoogleMapsApiKey());
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [externalRoute, setExternalRoute] = useState<{
    from: SelectedLocation;
    to: SelectedLocation;
    nonce: number;
  } | null>(null);
  const [lastEvaluation, setLastEvaluation] = useState<RouteEvaluationResult | null>(null);

  const initMaps = (key?: string) => {
    setMapsError(null);
    loadGoogleMapsApi(key)
      .then(() => {
        setMapsReady(true);
        setMapsError(null);
      })
      .catch((err: Error) => {
        setMapsReady(false);
        setMapsError(err.message);
      });
  };

  useEffect(() => {
    initMaps();
  }, []);

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomGoogleMapsApiKey(apiKeyInput);
    initMaps(apiKeyInput);
  };

  const lca = buildPresetSelectedLocation('lca', language)!;
  const pfo = buildPresetSelectedLocation('pfo', language)!;
  const limassol = buildPresetSelectedLocation('limassol', language)!;
  const peyia = buildPresetSelectedLocation('peyia', language)!;
  const paphos = buildPresetSelectedLocation('paphos-city', language)!;
  const larnaca = buildPresetSelectedLocation('larnaca-city', language)!;

  const scenarios: TestScenario[] = [
    {
      id: 'lca-germasogeia',
      titleRu: 'LCA → Пригород Лимассола (Гермасойя)',
      titleEn: 'LCA → Limassol Suburb (Germasogeia)',
      expected: 'allow',
      from: lca,
      to: {
        presetId: null,
        label: isRu ? 'Гермасойя (пригород Лимассола)' : 'Germasogeia (Limassol suburb)',
        coords: { lat: 34.7228, lng: 33.0856 },
      },
    },
    {
      id: 'lim-pissouri',
      titleRu: 'Лимассол → Писсури (село между Лимассолом и Пафосом)',
      titleEn: 'Limassol → Pissouri (village between Limassol & Paphos)',
      expected: 'allow',
      from: limassol,
      to: {
        presetId: null,
        label: isRu ? 'Писсури (село)' : 'Pissouri Village',
        coords: { lat: 34.6694, lng: 32.7013 },
      },
    },
    {
      id: 'pfo-larnaca',
      titleRu: 'PFO → Ларнака (проходит через Лимассол)',
      titleEn: 'PFO → Larnaca (passes via Limassol)',
      expected: 'allow',
      from: pfo,
      to: larnaca,
    },
    {
      id: 'lim-troodos',
      titleRu: 'Лимассол → Платрес / Троодос (горный маршрут)',
      titleEn: 'Limassol → Platres / Troodos (mountain route)',
      expected: 'allow',
      from: limassol,
      to: {
        presetId: null,
        label: isRu ? 'Платрес, Троодос' : 'Platres, Troodos',
        coords: { lat: 34.8897, lng: 32.8639 },
      },
    },
    {
      id: 'peyia-paphos',
      titleRu: 'Пейя → Пафос (далеко от Лимассола — БЛОК)',
      titleEn: 'Peyia → Paphos (far from Limassol — BLOCK)',
      expected: 'block',
      from: peyia,
      to: paphos,
    },
    {
      id: 'lca-kyrenia',
      titleRu: 'LCA → Кирения (Северный Кипр — БЛОК)',
      titleEn: 'LCA → Kyrenia (Northern Cyprus — BLOCK)',
      expected: 'block',
      from: lca,
      to: {
        presetId: null,
        label: isRu ? 'Кирения (Северный Кипр)' : 'Kyrenia (Northern Cyprus)',
        coords: { lat: 35.3363, lng: 33.3199 },
      },
    },
  ];

  const triggerScenario = (sc: TestScenario) => {
    setExternalRoute({
      from: sc.from,
      to: sc.to,
      nonce: Date.now(),
    });
  };

  return (
    <main className="pt-28 pb-20 px-4 sm:px-6 bg-gray-100 min-h-screen">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-yellow-400 border-4 border-black p-5 shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FlaskConical className="w-7 h-7 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
                  {isRu
                    ? 'Скрытая тестовая страница: Выбор на карте Google + Умный расчёт'
                    : 'Private Test Sandbox: Google Map Picker + Smart Pricing'}
                </h1>
                <p className="text-sm font-bold text-black/80 mt-1">
                  {isRu
                    ? 'База водителя: Лимассол · Северный Кипр запрещён · Формула: 15€ + 0.95€/км (округление до 5€) с сохранением фикс-тарифов · noindex.'
                    : 'Driver base: Limassol · Northern Cyprus blocked · Formula: €15 + €0.95/km (rounded to €5) preserving fixed rates · noindex.'}
                </p>
              </div>
            </div>

            <a
              href={buildLocalizedPath('home', language)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border-2 border-black font-black text-xs uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:bg-black hover:text-white transition-colors shrink-0 self-start"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isRu ? 'На главную' : 'Back Home'}</span>
            </a>
          </div>
        </div>

        <div className="bg-white border-4 border-black p-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm font-black">
              <KeyRound className="w-5 h-5 shrink-0" />
              <span>{isRu ? 'Движок карт:' : 'Map Engine:'}</span>
              {mapsReady ? (
                <span className="inline-flex items-center gap-1 text-green-700 bg-green-100 border-2 border-green-700 px-2 py-0.5 text-xs uppercase">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Google Maps API
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-green-800 bg-green-100 border-2 border-green-700 px-2 py-0.5 text-xs uppercase">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isRu
                    ? 'OpenStreetMap + OSRM (работает бесплатно без ключа)'
                    : 'OpenStreetMap + OSRM (active, free, no API key)'}
                </span>
              )}
            </div>

            {!mapsReady && (
              <form onSubmit={handleSaveApiKey} className="flex flex-1 max-w-md gap-2">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    isRu
                      ? 'Опционально: ключ Google Maps (AIzaSy...)'
                      : 'Optional: Google Maps key (AIzaSy...)'
                  }
                  className="brutal-input flex-1 px-3 h-10 text-sm bg-white"
                />
                <button
                  type="submit"
                  className="px-4 h-10 bg-yellow-400 hover:bg-yellow-300 border-2 border-black font-black text-xs uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
                >
                  {isRu ? 'Применить' : 'Apply'}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="bg-white border-4 border-black p-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          <div className="flex items-center gap-2 mb-3">
            <MapPin className="w-4 h-4" />
            <h2 className="text-xs font-black uppercase tracking-wider">
              {isRu
                ? 'Быстрые сценарии для проверки (кликните любой)'
                : 'Quick Test Scenarios (click any)'}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {scenarios.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => triggerScenario(sc)}
                className={`p-2.5 text-left border-2 border-black text-xs font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:translate-y-0.5 transition-all flex items-start gap-2 ${
                  sc.expected === 'allow'
                    ? 'bg-green-50 hover:bg-green-100'
                    : 'bg-red-50 hover:bg-red-100'
                }`}
              >
                {sc.expected === 'allow' ? (
                  <CheckCircle2 className="w-4 h-4 text-green-700 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <span>{isRu ? sc.titleRu : sc.titleEn}</span>
              </button>
            ))}
          </div>
        </div>

        <MapBookingWidget
          mapsReady={mapsReady}
          mapsError={mapsError}
          externalRoute={externalRoute}
          onEvaluationChange={setLastEvaluation}
        />

        {lastEvaluation && (
          <div className="bg-black text-white border-4 border-black p-5 shadow-[6px_6px_0px_0px_rgba(250,204,21,1)] font-mono text-xs space-y-2">
            <div className="flex items-center gap-2 text-yellow-400 font-black uppercase text-sm mb-2">
              <Info className="w-4 h-4" />
              <span>
                {isRu
                  ? 'Отладка логики (видно только на тестовой странице)'
                  : 'Logic Inspector (visible only on test page)'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-gray-400">Status / Reason</div>
                <div
                  className={
                    lastEvaluation.available
                      ? 'text-green-400 font-bold'
                      : 'text-red-400 font-bold'
                  }
                >
                  {lastEvaluation.available ? 'AVAILABLE' : 'BLOCKED'} ({lastEvaluation.reason})
                </div>
              </div>
              <div>
                <div className="text-gray-400">Pricing Source</div>
                <div>
                  {lastEvaluation.pricingSource} →{' '}
                  {lastEvaluation.priceEur ? `€${lastEvaluation.priceEur}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-gray-400">Distance / Time</div>
                <div>
                  {lastEvaluation.distanceKm} km / {lastEvaluation.durationMin} min (~
                  {lastEvaluation.debug.avgSpeedKmh} km/h)
                </div>
              </div>
              <div>
                <div className="text-gray-400">Dist to Limassol</div>
                <div>
                  A: {lastEvaluation.debug.distFromLimassolKm} km | B:{' '}
                  {lastEvaluation.debug.distToLimassolKm} km
                </div>
              </div>
              <div>
                <div className="text-gray-400">Matched Hubs</div>
                <div>
                  {lastEvaluation.debug.fromHubId || 'custom'} →{' '}
                  {lastEvaluation.debug.toHubId || 'custom'}
                </div>
              </div>
              <div>
                <div className="text-gray-400">Corridor Detour</div>
                <div>
                  +{lastEvaluation.debug.corridorDetourKm} km (max{' '}
                  {DEFAULT_PRICING_CONFIG.corridorMaxDetourKm} km)
                </div>
              </div>
              <div>
                <div className="text-gray-400">Paid Efficiency</div>
                <div>
                  {Math.round(lastEvaluation.debug.efficiencyRatio * 100)}% (min{' '}
                  {Math.round(DEFAULT_PRICING_CONFIG.remoteMinEfficiency * 100)}%)
                </div>
              </div>
              <div>
                <div className="text-gray-400">Mountain Surcharge</div>
                <div>+€{lastEvaluation.debug.mountainSurchargeEur}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
