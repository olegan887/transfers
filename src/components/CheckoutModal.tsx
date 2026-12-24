import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, ExternalLink } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../i18n/LanguageContext';
import { getGoogleScriptUrl, safeFetchGoogleScript } from '../lib/utils';
import {
  DEFAULT_PROMO_CODE,
  DEPOSIT_AMOUNT,
  FIXED_DISCOUNT_PROMO_CODE,
  FIXED_DISCOUNT_AMOUNT,
  FIXED_DISCOUNT_MIN_ORDER,
} from '../config';
import { handleInvalid } from '../lib/formUtils';
import { buildLocalizedPath } from '../lib/routing';
import { buildLeadMetaString } from '../lib/leadTracking';
import Autocomplete from 'react-google-autocomplete';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookingData: {
    from: string;
    to: string;
    fromName: string;
    toName: string;
    date: string;
    time: string;
    pax: string;
    isRoundTrip: boolean;
    returnDate: string;
    returnTime: string;
    nightFee?: number;
    nightLegsCount?: number;
    routeMapUrl?: string;
  };
  price: number;
  baseFare?: number;
  nightFee?: number;
  nightLegsCount?: number;
  vehicleName: string;
}

export default function CheckoutModal({
  isOpen,
  onClose,
  bookingData,
  price,
  baseFare,
  nightFee = 0,
  nightLegsCount = 0,
  vehicleName
}: CheckoutModalProps) {
  const effectiveNightFee = nightFee || bookingData.nightFee || 0;
  const effectiveNightLegs = nightLegsCount || bookingData.nightLegsCount || (effectiveNightFee > 10 ? 2 : effectiveNightFee > 0 ? 1 : 0);
  const { t, language } = useLanguage();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [messenger, setMessenger] = useState('whatsapp');
  const [flightNumber, setFlightNumber] = useState('');
  const [address, setAddress] = useState('');
  const [comment, setComment] = useState('');
  const [paymentMode, setPaymentMode] = useState<'full' | 'deposit'>('full');
  const [promoCode, setPromoCode] = useState('');
  const [discount, setDiscount] = useState(0);
  const [fixedDiscountEur, setFixedDiscountEur] = useState(0);
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleClose = () => {
    // Log abandoned checkout directly to Google Sheets if they entered at least a name or phone
    if (name || phone) {
      const GOOGLE_SCRIPT_URL = getGoogleScriptUrl();
      
      safeFetchGoogleScript(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        body: {
          action: 'log_lead',
          status: 'Abandoned Modal',
          name: name,
          phone: `${phone} (${messenger})`,
          email: email,
          pickup: bookingData.fromName,
          dropoff: bookingData.toName,
          date: bookingData.date,
          time: bookingData.time,
          passengers: bookingData.pax,
          vehicle: vehicleName,
          price: price,
          comments: `Flight: ${flightNumber} | Address: ${address} | Comment: ${comment} | RoundTrip: ${bookingData.isRoundTrip}${effectiveNightFee > 0 ? ` | NightTariff: +€${effectiveNightFee} (${effectiveNightLegs === 2 ? 'both legs' : '1 leg'})` : ''} | ${buildLeadMetaString({ language, date: bookingData.date })}${bookingData.routeMapUrl ? ` | Map: ${bookingData.routeMapUrl}` : ''}`
        }
      }).catch(err => console.error('Failed to log abandoned lead directly', err));
    }
    onClose();
  };

  useEffect(() => {
    // Removed auto-apply logic
  }, []);

  const hasDiscount = discount > 0 || fixedDiscountEur > 0;
  const finalPrice = Math.max(1, Math.round(price * (1 - discount)) - fixedDiscountEur);
  const canPayDeposit = finalPrice >= DEPOSIT_AMOUNT;

  const isTestName = (val?: string): boolean => {
    if (!val) return false;
    const s = val.trim().toUpperCase().replace(/[\s\u00A0]+/g, ' ');
    return s === 'TEST 0709' || s === 'ТЕСТ 0709' || s === 'TEST' || s === 'ТЕСТ' || s.startsWith('TEST 0709') || s.startsWith('ТЕСТ 0709');
  };

  useEffect(() => {
    if (!canPayDeposit && paymentMode === 'deposit') {
      setPaymentMode('full');
    }
  }, [canPayDeposit, paymentMode]);

  const handlePromoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPromoCode(e.target.value.toUpperCase());
  };


  const handlePromoApply = () => {
    const code = promoCode.trim().toUpperCase();
    if (code === DEFAULT_PROMO_CODE) {
      setDiscount(0.05);
      setFixedDiscountEur(0);
      setAppliedPromoCode(code);
      setError('');
    } else if (code === FIXED_DISCOUNT_PROMO_CODE) {
      if (price < FIXED_DISCOUNT_MIN_ORDER) {
        setDiscount(0);
        setFixedDiscountEur(0);
        setAppliedPromoCode('');
        setError(
          language === 'ru'
            ? `Промокод действует при заказе от €${FIXED_DISCOUNT_MIN_ORDER}`
            : `This promo code is valid for orders from €${FIXED_DISCOUNT_MIN_ORDER}`
        );
      } else {
        setDiscount(0);
        setFixedDiscountEur(FIXED_DISCOUNT_AMOUNT);
        setAppliedPromoCode(code);
        setError('');
      }
    } else if (code) {
      setDiscount(0);
      setFixedDiscountEur(0);
      setAppliedPromoCode('');
      setError(t('booking.promoInvalid'));
    } else {
      setDiscount(0);
      setFixedDiscountEur(0);
      setAppliedPromoCode('');
      setError('');
    }
  };


  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {

    e.preventDefault();
    setIsLoading(true);
    setError('');

    const GOOGLE_SCRIPT_URL = getGoogleScriptUrl();

    // Log the lead before redirecting
    safeFetchGoogleScript(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      body: {
        action: 'log_lead',
        status: 'Initiated checkout',
        name: name,
        phone: `${phone} (${messenger})`,
        email: email,
        pickup: bookingData.fromName,
        dropoff: bookingData.toName,
        date: bookingData.date,
        time: bookingData.time,
        passengers: bookingData.pax,
        vehicle: vehicleName,
        price: finalPrice,
        comments: `Flight: ${flightNumber} | Address: ${address} | Comment: ${comment} | RoundTrip: ${bookingData.isRoundTrip}${effectiveNightFee > 0 ? ` | NightTariff: +€${effectiveNightFee} (${effectiveNightLegs === 2 ? 'both legs' : '1 leg'})` : ''}${bookingData.routeMapUrl ? ` | Map: ${bookingData.routeMapUrl}` : ''}`
      }
    }).catch(err => console.error('Failed to log checkout lead directly', err));

    try {
      // ⚡ TEST MODE BYPASS: If Name is "TEST 0709", bypass Stripe directly!
      if (isTestName(name)) {
        const testSessionId = `TEST-${Date.now().toString().slice(-6)}`;
        const testPayload = {
          name: name.trim(),
          phone: `${phone} (${messenger})`,
          email: email || 'test@example.com',
          pickup: bookingData.fromName,
          dropoff: bookingData.toName,
          date: bookingData.date,
          time: bookingData.time,
          passengers: bookingData.pax,
          vehicle: vehicleName,
          price: finalPrice,
          type: bookingData.isRoundTrip ? 'Round Trip (В обе стороны)' : 'One Way (В одну сторону)',
          comments: `[ТЕСТОВЫЙ ЗАКАЗ TEST 0709 - БЕЗ ОПЛАТЫ STRIPE] Оплата: ${paymentMode === 'deposit' ? `Депозит €${DEPOSIT_AMOUNT}, остаток €${Math.max(0, finalPrice - DEPOSIT_AMOUNT)} наличными` : 'Полная оплата'} | Рейс: ${flightNumber || 'N/A'} | Адрес: ${address || 'N/A'}${comment ? ` | ${comment}` : ''}${bookingData.isRoundTrip ? ` | Обратно: ${bookingData.returnDate} в ${bookingData.returnTime}` : ''}${bookingData.routeMapUrl ? ` | Маршрут: ${bookingData.routeMapUrl}` : ''} | Ref: ${testSessionId}`
        };

        try {
          await safeFetchGoogleScript(GOOGLE_SCRIPT_URL, {
            method: 'POST',
            body: testPayload
          });
        } catch (scriptErr) {
          console.warn('Test order background sync notice:', scriptErr);
        }

        window.location.href = `${window.location.origin}${buildLocalizedPath('success', language)}?direct_success=true&session_id=${testSessionId}`;
        return;
      }

      // Call Google Apps Script via safeFetchGoogleScript (proxies but has direct fallback)
      const response = await safeFetchGoogleScript(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        body: {
          action: 'create_stripe_session',
          bookingData: {
            from: bookingData.from,
            to: bookingData.to,
            fromName: bookingData.fromName,
            toName: bookingData.toName,
            date: bookingData.date,
            time: bookingData.time,
            pax: bookingData.pax,
            isRoundTrip: bookingData.isRoundTrip,
            returnDate: bookingData.returnDate,
            returnTime: bookingData.returnTime,
            name: name,
            phone: phone,
            messenger: messenger,
            email: email,
            flightNumber: flightNumber,
            address: address,
            comment: [
              comment,
              appliedPromoCode
                ? `Promo: ${appliedPromoCode} (${fixedDiscountEur > 0 ? `-€${fixedDiscountEur}` : `-${Math.round(discount * 100)}%`})`
                : '',
              bookingData.routeMapUrl ? `Map: ${bookingData.routeMapUrl}` : '',
            ]
              .filter(Boolean)
              .join(' | '),
            paymentMode: paymentMode,
            nightFee: effectiveNightFee,
            nightLegsCount: effectiveNightLegs,
          },
          price: finalPrice,
          vehicleName: vehicleName,
          originUrl: window.location.origin + window.location.pathname.replace(/\/$/, '')
        }
      });

      if (!response.ok) {
        throw new Error('Failed to reach booking server');
      }

      const data = await response.json();
      if (data.result === 'success' && data.url) {
        // Redirect directly to Stripe Checkout url!
        window.location.href = data.url;
      } else if (data.result === 'success' && !data.url) {
        throw new Error(
          language === 'ru'
            ? 'Похоже, в Google Apps Script загружена старая версия кода! Шаг 1: скопируйте новый код в Apps Script из файла google-apps-script.js. Шаг 2: пропишите STRIPE_SECRET_KEY в свойствах проекта. Шаг 3: обязательно сделайте «Новое развертывание» (New Deployment).'
            : 'It looks like the old version of Google Apps Script is loaded! Step 1: Copy the new code from google-apps-script.js. Step 2: Configure STRIPE_SECRET_KEY in Script Properties. Step 3: Be sure to deploy it as a "New Deployment".'
        );
      } else {
        throw new Error(data.message || 'Error occurred starting checkout. Please try again.');
      }
      
    } catch (err: any) {
      console.error('Checkout error:', err);
      setError(err.message || 'Something went wrong. Please try again.');
      setIsLoading(false);
    }
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-2 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={handleClose}
          />
          
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-2xl bg-white border-4 border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] overflow-hidden z-10 max-h-[96dvh] flex flex-col"
          >
            <div className="flex items-center justify-between px-3.5 py-2 border-b-4 border-black bg-yellow-400 shrink-0">
              <h3 className="text-base font-black text-black uppercase tracking-tight">{t('booking.checkoutTitle')}</h3>
              <button 
                onClick={handleClose}
                className="p-1 text-black hover:bg-black hover:text-white border-2 border-transparent hover:border-black transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-2.5 sm:p-3.5 overflow-y-auto custom-scrollbar">
              <div className="mb-2.5 p-2.5 bg-gray-50 border-2 border-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]">
                <div className="flex justify-between items-start gap-3 mb-1">
                  <span className="text-black font-bold text-sm sm:text-base leading-snug min-w-0 break-words">
                    {bookingData.fromName} → {bookingData.toName}
                  </span>
                  <div className="text-right shrink-0">
                    {hasDiscount && (
                      <span className="text-gray-400 line-through text-xs mr-2">€{price}</span>
                    )}
                    <span className="text-black font-black text-base sm:text-lg">€{finalPrice}</span>
                  </div>
                </div>
                <div className="text-gray-600 font-bold text-xs flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span>{bookingData.date} {bookingData.time}</span>
                  {bookingData.isRoundTrip && (
                    <>
                      <span className="text-black">|</span>
                      <span className="text-black">{t('booking.returnDate')}: {bookingData.returnDate} {bookingData.returnTime}</span>
                    </>
                  )}
                  <span>•</span>
                  <span>{bookingData.pax} {bookingData.pax === '1' ? t('booking.passenger1') : t('booking.passenger2')}</span>
                  <span>•</span>
                  <span>{vehicleName}</span>
                  {bookingData.routeMapUrl && (
                    <>
                      <span>•</span>
                      <a
                        href={bookingData.routeMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-black underline decoration-2 hover:bg-yellow-300 px-1 transition-colors"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>{language === 'ru' ? 'Маршрут на карте' : 'Route on map'}</span>
                      </a>
                    </>
                  )}
                </div>
                {effectiveNightFee > 0 && (
                  <div className="mt-1.5 pt-1.5 border-t border-dashed border-gray-300 flex items-center justify-between text-xs font-black text-amber-900 bg-amber-50 px-2 py-0.5 border border-amber-300">
                    <span className="flex items-center gap-1.5">
                      <span>🌙</span>
                      <span>
                        {effectiveNightLegs === 2
                          ? t('booking.nightTariffBothBadge')
                          : t('booking.nightTariffBadge')}
                      </span>
                    </span>
                    <span>+€{effectiveNightFee}</span>
                  </div>
                )}
              </div>

              {error && (
                <div className="mb-2.5 p-2 bg-red-100 border-2 border-red-600 text-red-600 font-bold text-xs shadow-[2px_2px_0px_0px_rgba(220,38,38,1)]">
                  {error}
                </div>
              )}

              <form id="checkout-form" onSubmit={handleSubmit} onInvalid={handleInvalid} className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                      {t('booking.name')}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="brutal-input w-full px-3 h-11 sm:h-10 text-base md:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                      {t('contact.email') || 'Email'}
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="your@email.com"
                      className="brutal-input w-full px-3 h-11 sm:h-10 text-base md:text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                    {t('booking.phone')}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+357 99 123456"
                      className="brutal-input w-full px-3 h-11 sm:h-10 text-base md:text-sm sm:col-span-2"
                    />
                    <div className="flex gap-1 sm:col-span-1">
                      {['whatsapp', 'telegram', 'sms'].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMessenger(m)}
                          className={`flex-1 h-11 sm:h-10 text-[10px] font-black uppercase border-2 border-black transition-all ${
                            messenger === m 
                              ? 'bg-black text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] transform translate-x-[1px] translate-y-[1px]' 
                              : 'bg-white text-black hover:bg-gray-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]'
                          }`}
                        >
                          {m === 'whatsapp' ? 'WhatsApp' : m === 'telegram' ? 'Telegram' : 'SMS'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                      {t('booking.flightNumber')}
                    </label>
                    <input
                      type="text"
                      value={flightNumber}
                      onChange={(e) => setFlightNumber(e.target.value)}
                      className="brutal-input w-full px-3 h-11 sm:h-10 text-base md:text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                      {t('booking.address')}
                    </label>
                    <Autocomplete
                      apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}
                      onPlaceSelected={(place) => {
                        setAddress(place.formatted_address || place.name || '');
                      }}
                      defaultValue={address}
                      onChange={(e: any) => setAddress(e.target.value)}
                      options={{
                        types: ["establishment", "geocode"],
                        componentRestrictions: { country: "cy" },
                      }}
                      className="brutal-input w-full px-3 h-11 sm:h-10 text-base md:text-sm"
                      placeholder={t('booking.addressPlaceholder')}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
                  <div>
                    <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                      {t('booking.paymentMode')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('full')}
                        className={`p-2 border-2 border-black text-left transition-all flex flex-col justify-between min-h-[62px] ${
                          paymentMode === 'full'
                            ? 'bg-yellow-400 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] transform -translate-y-0.5'
                            : 'bg-white hover:bg-gray-50 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]'
                        }`}
                      >
                        <div className="text-[10px] font-black text-black uppercase leading-tight">{t('booking.payFull')}</div>
                        <div className="text-sm text-black font-black">€{finalPrice}</div>
                      </button>
                      <button
                        type="button"
                        disabled={!canPayDeposit}
                        onClick={() => setPaymentMode('deposit')}
                        className={`p-2 border-2 border-black text-left transition-all flex flex-col justify-between min-h-[62px] ${
                          !canPayDeposit
                            ? 'opacity-40 cursor-not-allowed bg-gray-100 shadow-none'
                            : paymentMode === 'deposit'
                            ? 'bg-yellow-400 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] transform -translate-y-0.5'
                            : 'bg-white hover:bg-gray-50 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]'
                        }`}
                      >
                        <div className="text-[10px] font-black text-black uppercase leading-tight">{t('booking.payDeposit')}</div>
                        <div className="text-[11px] text-black font-bold leading-tight">€{DEPOSIT_AMOUNT} {t('booking.now')} / €{Math.max(0, finalPrice - DEPOSIT_AMOUNT)} {t('booking.cash')}</div>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div>
                      <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                        {t('booking.promoLabel')}
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={promoCode}
                          onChange={handlePromoChange}
                          className="brutal-input flex-1 px-2.5 h-10 text-base md:text-sm uppercase"
                        />
                        <button
                          type="button"
                          onClick={handlePromoApply}
                          className="bg-black text-white px-3 h-10 text-xs font-black uppercase border-2 border-black hover:bg-gray-800 transition-colors whitespace-nowrap"
                        >
                          {t('booking.promoApply')}
                        </button>
                      </div>
                      {hasDiscount && (
                        <div className="text-green-600 font-bold text-[10px] mt-0.5 uppercase tracking-wider">
                          {fixedDiscountEur > 0
                            ? language === 'ru'
                              ? `Промокод применен: -€${fixedDiscountEur}`
                              : `Promo applied: -€${fixedDiscountEur}`
                            : t('booking.promoApplied')}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-black uppercase tracking-wider mb-0.5">
                        {t('booking.comment')}
                      </label>
                      <input
                        type="text"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="brutal-input w-full px-2.5 h-10 text-base md:text-sm"
                      />
                    </div>
                  </div>
                </div>
              </form>
            </div>

            <div className="px-3.5 py-2.5 border-t-4 border-black bg-gray-50 shrink-0">
              <div className="flex items-center justify-between mb-1">
                <span className="text-black font-black uppercase text-xs sm:text-sm">{t('booking.totalToPay')}</span>
                <span className="text-xl sm:text-2xl font-black text-black">€{paymentMode === 'full' ? finalPrice : Math.min(finalPrice, DEPOSIT_AMOUNT)}</span>
              </div>

              <p className="text-[10px] font-bold text-gray-600 text-center mb-2 uppercase tracking-wider">
                {t('booking.securePayment')}
              </p>
              <button
                form="checkout-form"
                type="submit"
                disabled={isLoading}
                className="brutal-btn w-full h-11 sm:h-12 text-base uppercase flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    {t('booking.processing')}
                  </>
                ) : (
                  t('booking.pay')
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return createPortal(modalContent, document.body);
}
