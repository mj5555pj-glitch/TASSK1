import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import { User } from '../types';
import {
  formatArabicDateTime,
  formatRelativeLocationAge,
  getLocationAgeMinutes,
} from '../utils/time';
import {
  MapPin,
  Navigation,
  Search,
  ExternalLink,
  AlertTriangle,
  Clock,
  Wrench,
  Phone,
} from 'lucide-react';

interface Props {
  technicians: User[];
}

interface TechnicianPinData {
  technician: User;
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt: string;
}

const DEFAULT_IRAQ_CENTER = { lat: 33.3152, lng: 44.3661 };

function getFreshnessStyle(ageMinutes: number | null) {
  if (ageMinutes === null) {
    return {
      pinBg: '#64748b',
      pinBorder: '#334155',
      pillBg: '#475569',
      badgeClass:
        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    };
  }
  if (ageMinutes <= 15) {
    return {
      pinBg: '#10b981',
      pinBorder: '#065f46',
      pillBg: '#047857',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
    };
  }
  if (ageMinutes <= 60) {
    return {
      pinBg: '#2563eb',
      pinBorder: '#1e3a8a',
      pillBg: '#1d4ed8',
      badgeClass:
        'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
    };
  }
  return {
    pinBg: '#f59e0b',
    pinBorder: '#92400e',
    pillBg: '#b45309',
    badgeClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  };
}

function MapCameraController({
  targetLat,
  targetLng,
  targetZoom,
  nonce,
}: {
  targetLat: number | null;
  targetLng: number | null;
  targetZoom: number;
  nonce: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || targetLat === null || targetLng === null || nonce === 0) return;
    map.panTo({ lat: targetLat, lng: targetLng });
    map.setZoom(targetZoom);
  }, [map, targetLat, targetLng, targetZoom, nonce]);

  return null;
}

function MapApiStatusNotice() {
  const status = useApiLoadingStatus();
  if (
    status !== APILoadingStatus.FAILED &&
    status !== APILoadingStatus.AUTH_FAILURE
  ) {
    return null;
  }

  return (
    <div className="absolute inset-x-3 top-3 z-20 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/90 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2 shadow-lg">
      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
      <span>
        تعذر تحميل خرائط Google في هذه اللحظة. يرجى التحقق من صلاحية مفتاح API أو حصة الاستخدام.
      </span>
    </div>
  );
}

function TechnicianPinMarker({
  item,
  nowMs,
  isSelected,
  onSelect,
  onClose,
}: {
  item: TechnicianPinData;
  nowMs: number;
  isSelected: boolean;
  onSelect: (techId: string) => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const ageMinutes = getLocationAgeMinutes(item.capturedAt, nowMs);
  const ageLabel = formatRelativeLocationAge(item.capturedAt, nowMs);
  const style = getFreshnessStyle(ageMinutes);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.lat, lng: item.lng }}
        onClick={() => onSelect(item.technician.id)}
        title={`${item.technician.fullName} — ${ageLabel}`}
      >
        <div className="flex flex-col items-center cursor-pointer">
          <div
            className="px-2.5 py-0.5 mb-1 rounded-full text-white text-[10px] font-bold shadow-md border border-white/85 whitespace-nowrap flex items-center gap-1"
            style={{ backgroundColor: style.pillBg }}
          >
            <span>{item.technician.fullName}</span>
            <span className="opacity-85">·</span>
            <span>{ageLabel}</span>
          </div>
          <Pin
            background={style.pinBg}
            borderColor={style.pinBorder}
            glyphColor="#ffffff"
            scale={1.15}
          />
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={270}>
          <div className="text-slate-900 text-right space-y-2 p-1" dir="rtl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
              <span className="font-black text-xs text-slate-900">
                {item.technician.fullName}
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0"
                style={{ backgroundColor: style.pillBg }}
              >
                {ageLabel}
              </span>
            </div>

            {item.technician.phone && (
              <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="font-mono" dir="ltr">
                  {item.technician.phone}
                </span>
              </div>
            )}

            <div className="text-[11px] text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
              <span>
                آخر تحديث للموقع: <strong>{ageLabel}</strong> ({formatArabicDateTime(item.capturedAt)})
              </span>
            </div>

            <div
              className="text-[10px] font-mono text-slate-500 flex items-center justify-between gap-2 bg-slate-100 px-2 py-1 rounded-lg"
              dir="ltr"
            >
              <span>
                {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
              </span>
              {typeof item.accuracy === 'number' && (
                <span>±{item.accuracy}m</span>
              )}
            </div>

            <a
              href={`https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span>فتح في خرائط Google</span>
            </a>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export const TechnicianLocationsPage: React.FC<Props> = ({ technicians }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTechId, setSelectedTechId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [cameraTarget, setCameraTarget] = useState<{
    lat: number | null;
    lng: number | null;
    zoom: number;
    nonce: number;
  }>({
    lat: null,
    lng: null,
    zoom: 12,
    nonce: 0,
  });

  // Live relative time ticker every 30 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const technicianPins: TechnicianPinData[] = useMemo(() => {
    return technicians
      .filter(
        (t) =>
          t.lastLocation &&
          typeof t.lastLocation.lat === 'number' &&
          typeof t.lastLocation.lng === 'number' &&
          !isNaN(t.lastLocation.lat) &&
          !isNaN(t.lastLocation.lng)
      )
      .map((t) => ({
        technician: t,
        lat: t.lastLocation!.lat,
        lng: t.lastLocation!.lng,
        accuracy: t.lastLocation!.accuracy,
        capturedAt: t.lastLocation!.capturedAt,
      }));
  }, [technicians]);

  const filteredTechnicians = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = technicians.filter((tech) => {
      if (!q) return true;
      return (
        tech.fullName.toLowerCase().includes(q) ||
        (tech.phone || '').includes(searchQuery.trim())
      );
    });

    // Sort: freshest locations first, then technicians without location
    return [...list].sort((a, b) => {
      const aTime = a.lastLocation?.capturedAt
        ? new Date(a.lastLocation.capturedAt).getTime()
        : 0;
      const bTime = b.lastLocation?.capturedAt
        ? new Date(b.lastLocation.capturedAt).getTime()
        : 0;
      return bTime - aTime;
    });
  }, [technicians, searchQuery]);

  const visiblePins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return technicianPins;
    return technicianPins.filter(
      (p) =>
        p.technician.fullName.toLowerCase().includes(q) ||
        (p.technician.phone || '').includes(searchQuery.trim())
    );
  }, [technicianPins, searchQuery]);

  const initialMapCenter = useMemo(() => {
    if (visiblePins.length > 0) {
      return { lat: visiblePins[0].lat, lng: visiblePins[0].lng };
    }
    if (technicianPins.length > 0) {
      return { lat: technicianPins[0].lat, lng: technicianPins[0].lng };
    }
    return DEFAULT_IRAQ_CENTER;
  }, [visiblePins, technicianPins]);

  const recent15MinCount = useMemo(
    () =>
      technicianPins.filter((p) => {
        const mins = getLocationAgeMinutes(p.capturedAt, nowMs);
        return mins !== null && mins <= 15;
      }).length,
    [technicianPins, nowMs]
  );

  const withoutLocationCount = technicians.length - technicianPins.length;

  const focusOnTechnician = (pin: TechnicianPinData) => {
    setSelectedTechId(pin.technician.id);
    setCameraTarget((prev) => ({
      lat: pin.lat,
      lng: pin.lng,
      zoom: 15,
      nonce: prev.nonce + 1,
    }));
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header & Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white">
                موقع الفنيين
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                عرض موقع كل فني على الخريطة مع وقت آخر تحديث للموقع
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
              <div className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold">
                فنيون بموقع
              </div>
              <div className="text-base font-black text-blue-900 dark:text-white tabular-nums">
                {technicianPins.length} / {technicians.length}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
              <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">
                محدّث (آخر 15 د)
              </div>
              <div className="text-base font-black text-emerald-900 dark:text-white tabular-nums">
                {recent15MinCount}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] text-slate-600 dark:text-slate-400 font-semibold">
                بدون موقع
              </div>
              <div className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                {Math.max(0, withoutLocationCount)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Map + Technicians List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Google Map */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-sm space-y-3">
          {/* Freshness Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold px-1">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                آخر 15 دقيقة
              </span>
              <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-300">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" />
                آخر ساعة
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                أقدم من ساعة
              </span>
            </div>
            <span className="text-slate-500 dark:text-slate-400">
              الظاهر على الخريطة: <strong className="tabular-nums">{visiblePins.length}</strong>
            </span>
          </div>

          <div className="relative w-full h-[440px] sm:h-[540px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
            {!apiKey ? (
              <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                <AlertTriangle className="w-10 h-10 text-amber-500" />
                <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  مفتاح خرائط Google غير مهيأ بعد
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md">
                  يرجى التأكد من توفر متغير البيئة VITE_GOOGLE_MAPS_API_KEY لعرض الخريطة التفاعلية.
                </p>
              </div>
            ) : (
              <APIProvider apiKey={apiKey} libraries={['marker']} language="ar" region="IQ">
                <MapApiStatusNotice />
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={initialMapCenter}
                  defaultZoom={visiblePins.length > 0 ? 12 : 6}
                  gestureHandling="greedy"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapCameraController
                    targetLat={cameraTarget.lat}
                    targetLng={cameraTarget.lng}
                    targetZoom={cameraTarget.zoom}
                    nonce={cameraTarget.nonce}
                  />
                  {visiblePins.map((item) => (
                    <TechnicianPinMarker
                      key={item.technician.id}
                      item={item}
                      nowMs={nowMs}
                      isSelected={selectedTechId === item.technician.id}
                      onSelect={(techId) => setSelectedTechId(techId)}
                      onClose={() => setSelectedTechId(null)}
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            )}
          </div>
        </div>

        {/* Technicians Locations Sidebar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col max-h-[600px]">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>مواقع الفنيين ({technicians.length})</span>
            </h2>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الفني أو رقمه..."
                className="w-full pr-8 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="mt-3 space-y-2.5 overflow-y-auto flex-1 pr-0.5">
            {filteredTechnicians.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                لا يوجد فنيون مطابقون للبحث.
              </div>
            ) : (
              filteredTechnicians.map((tech) => {
                const pin = technicianPins.find((p) => p.technician.id === tech.id);
                const ageMinutes = pin ? getLocationAgeMinutes(pin.capturedAt, nowMs) : null;
                const ageLabel = pin ? formatRelativeLocationAge(pin.capturedAt, nowMs) : 'لم يُحدد بعد';
                const style = getFreshnessStyle(ageMinutes);

                return (
                  <div
                    key={tech.id}
                    className={`p-3 rounded-xl border transition-all ${
                      selectedTechId === tech.id
                        ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 dark:border-blue-500/40'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {tech.fullName}
                        </div>
                        {tech.phone && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                            {tech.phone}
                          </div>
                        )}
                      </div>

                      {pin ? (
                        <button
                          type="button"
                          onClick={() => focusOnTechnician(pin)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                        >
                          <Navigation className="w-3 h-3" />
                          <span>عرض</span>
                        </button>
                      ) : (
                        <span className="px-2 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-semibold shrink-0">
                          بدون موقع
                        </span>
                      )}
                    </div>

                    <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${style.badgeClass}`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{ageLabel}</span>
                      </span>

                      {pin && (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatArabicDateTime(pin.capturedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
