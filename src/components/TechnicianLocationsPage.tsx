import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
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
  Clock,
  Wrench,
  Layers,
  Maximize2,
  ExternalLink,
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

type MapLayerMode = 'street' | 'satellite';

const DEFAULT_IRAQ_CENTER = { lat: 33.3152, lng: 44.3661 };

function getFreshnessStyle(ageMinutes: number | null) {
  if (ageMinutes === null) {
    return {
      pillClasses: 'bg-slate-600 border-white',
      dotClasses: 'bg-slate-600 border-white',
      badgeClass:
        'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    };
  }
  if (ageMinutes <= 15) {
    return {
      pillClasses: 'bg-emerald-700 border-white',
      dotClasses: 'bg-emerald-500 border-emerald-950',
      badgeClass:
        'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
    };
  }
  if (ageMinutes <= 60) {
    return {
      pillClasses: 'bg-blue-700 border-white',
      dotClasses: 'bg-blue-600 border-blue-950',
      badgeClass:
        'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
    };
  }
  return {
    pillClasses: 'bg-amber-700 border-white',
    dotClasses: 'bg-amber-500 border-amber-950',
    badgeClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  };
}

function buildMarkerIcon(item: TechnicianPinData, nowMs: number): L.DivIcon {
  const ageMinutes = getLocationAgeMinutes(item.capturedAt, nowMs);
  const ageLabel = formatRelativeLocationAge(item.capturedAt, nowMs);
  const style = getFreshnessStyle(ageMinutes);

  const wrapper = document.createElement('div');
  wrapper.className = 'flex flex-col items-center -translate-x-1/2 -translate-y-full select-none cursor-pointer';
  wrapper.dir = 'rtl';

  const pill = document.createElement('div');
  pill.className = `px-2.5 py-0.5 mb-1 rounded-full text-white text-[11px] font-bold shadow-md border whitespace-nowrap flex items-center gap-1 ${style.pillClasses}`;

  const nameSpan = document.createElement('span');
  nameSpan.textContent = item.technician.fullName;

  const sepSpan = document.createElement('span');
  sepSpan.className = 'opacity-80';
  sepSpan.textContent = '·';

  const ageSpan = document.createElement('span');
  ageSpan.textContent = ageLabel;

  pill.append(nameSpan, sepSpan, ageSpan);

  const pinDot = document.createElement('div');
  pinDot.className = `w-4 h-4 rounded-full border-2 shadow-lg ${style.dotClasses}`;

  const stem = document.createElement('div');
  stem.className = 'w-0.5 h-2 bg-slate-800/80 rounded-b-full';

  wrapper.append(pill, pinDot, stem);

  return L.divIcon({
    html: wrapper,
    className: '',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -34],
  });
}

function buildPopupElement(item: TechnicianPinData, nowMs: number): HTMLElement {
  const ageMinutes = getLocationAgeMinutes(item.capturedAt, nowMs);
  const ageLabel = formatRelativeLocationAge(item.capturedAt, nowMs);
  const style = getFreshnessStyle(ageMinutes);

  const container = document.createElement('div');
  container.dir = 'rtl';
  container.className = 'text-right text-slate-900 space-y-2 min-w-[220px] font-sans';

  const header = document.createElement('div');
  header.className = 'flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5';

  const title = document.createElement('span');
  title.className = 'font-black text-xs text-slate-900';
  title.textContent = item.technician.fullName;

  const badge = document.createElement('span');
  badge.className = `px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0 ${style.pillClasses}`;
  badge.textContent = ageLabel;

  header.append(title, badge);
  container.append(header);

  if (item.technician.phone) {
    const phoneRow = document.createElement('div');
    phoneRow.className = 'text-[11px] text-slate-700 font-mono';
    phoneRow.dir = 'ltr';
    phoneRow.textContent = item.technician.phone;
    container.append(phoneRow);
  }

  const timeRow = document.createElement('div');
  timeRow.className = 'text-[11px] text-slate-700 leading-relaxed';
  timeRow.textContent = `آخر تحديث للموقع: ${ageLabel} (${formatArabicDateTime(item.capturedAt)})`;
  container.append(timeRow);

  const coordsBox = document.createElement('div');
  coordsBox.className =
    'text-[10px] font-mono text-slate-600 flex items-center justify-between gap-2 bg-slate-100 px-2 py-1 rounded-lg';
  coordsBox.dir = 'ltr';

  const coordsText = document.createElement('span');
  coordsText.textContent = `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`;
  coordsBox.append(coordsText);

  if (typeof item.accuracy === 'number') {
    const accText = document.createElement('span');
    accText.textContent = `±${item.accuracy}m`;
    coordsBox.append(accText);
  }
  container.append(coordsBox);

  const actionsRow = document.createElement('div');
  actionsRow.className = 'grid grid-cols-2 gap-1.5 pt-0.5';

  const mapsMeLink = document.createElement('a');
  mapsMeLink.href = `geo:${item.lat},${item.lng}?q=${item.lat},${item.lng}(${encodeURIComponent(item.technician.fullName)})`;
  mapsMeLink.className =
    'py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 !text-white text-[10px] font-bold text-center no-underline transition-colors';
  mapsMeLink.textContent = 'فتح في Maps.me';

  const osmLink = document.createElement('a');
  osmLink.href = `https://www.openstreetmap.org/?mlat=${item.lat}&mlon=${item.lng}#map=16/${item.lat}/${item.lng}`;
  osmLink.target = '_blank';
  osmLink.rel = 'noopener noreferrer';
  osmLink.className =
    'py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 !text-white text-[10px] font-bold text-center no-underline transition-colors';
  osmLink.textContent = 'خريطة OSM';

  actionsRow.append(mapsMeLink, osmLink);
  container.append(actionsRow);

  return container;
}

export const TechnicianLocationsPage: React.FC<Props> = ({ technicians }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTechId, setSelectedTechId] = useState<string | null>(null);
  const [mapLayer, setMapLayer] = useState<MapLayerMode>('street');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersMapRef = useRef<Map<string, L.Marker>>(new Map());
  const hasInitialFitRef = useRef<boolean>(false);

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

  const recent15MinCount = useMemo(
    () =>
      technicianPins.filter((p) => {
        const mins = getLocationAgeMinutes(p.capturedAt, nowMs);
        return mins !== null && mins <= 15;
      }).length,
    [technicianPins, nowMs]
  );

  const withoutLocationCount = technicians.length - technicianPins.length;

  // Initialize Leaflet OpenStreetMap instance
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [DEFAULT_IRAQ_CENTER.lat, DEFAULT_IRAQ_CENTER.lng],
      zoom: 6,
      zoomControl: true,
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      markersMapRef.current.clear();
      tileLayerRef.current = null;
      map.remove();
      mapRef.current = null;
      hasInitialFitRef.current = false;
    };
  }, []);

  // Switch between OpenStreetMap Streets & Esri Satellite (both keyless)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const tileUrl =
      mapLayer === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution =
      mapLayer === 'satellite'
        ? 'Esri World Imagery'
        : '© OpenStreetMap contributors';

    const layer = L.tileLayer(tileUrl, {
      attribution,
      maxZoom: 19,
    });
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [mapLayer]);

  // Sync technician pins onto the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existing = markersMapRef.current;
    const activeIds = new Set(visiblePins.map((p) => p.technician.id));

    for (const [id, marker] of existing.entries()) {
      if (!activeIds.has(id)) {
        map.removeLayer(marker);
        existing.delete(id);
      }
    }

    visiblePins.forEach((pin) => {
      const icon = buildMarkerIcon(pin, nowMs);
      const popupEl = buildPopupElement(pin, nowMs);
      const currentMarker = existing.get(pin.technician.id);

      if (currentMarker) {
        currentMarker.setLatLng([pin.lat, pin.lng]);
        currentMarker.setIcon(icon);
        if (currentMarker.getPopup()) {
          currentMarker.setPopupContent(popupEl);
        } else {
          currentMarker.bindPopup(popupEl, { maxWidth: 280 });
        }
      } else {
        const marker = L.marker([pin.lat, pin.lng], { icon })
          .addTo(map)
          .bindPopup(popupEl, { maxWidth: 280 });

        marker.on('click', () => {
          setSelectedTechId(pin.technician.id);
        });

        existing.set(pin.technician.id, marker);
      }
    });

    if (visiblePins.length > 0 && !hasInitialFitRef.current) {
      hasInitialFitRef.current = true;
      if (visiblePins.length === 1) {
        map.setView([visiblePins[0].lat, visiblePins[0].lng], 14);
      } else {
        const bounds = L.latLngBounds(visiblePins.map((p) => [p.lat, p.lng] as [number, number]));
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      }
    }
  }, [visiblePins, nowMs]);

  const focusOnTechnician = (pin: TechnicianPinData) => {
    setSelectedTechId(pin.technician.id);
    const map = mapRef.current;
    if (!map) return;

    map.flyTo([pin.lat, pin.lng], 15, { duration: 0.65 });
    const marker = markersMapRef.current.get(pin.technician.id);
    if (marker) {
      marker.openPopup();
    }
  };

  const fitAllTechnicians = () => {
    const map = mapRef.current;
    if (!map) return;

    if (visiblePins.length === 0) {
      map.setView([DEFAULT_IRAQ_CENTER.lat, DEFAULT_IRAQ_CENTER.lng], 6);
      return;
    }
    if (visiblePins.length === 1) {
      map.flyTo([visiblePins[0].lat, visiblePins[0].lng], 14, { duration: 0.6 });
      return;
    }
    const bounds = L.latLngBounds(visiblePins.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header & Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-md shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white">
                موقع الفنيين
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                خرائط OpenStreetMap / Maps.me الحرة — عرض موقع كل فني ووقت آخر تحديث مباشرة بدون مفتاح API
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
        {/* OpenStreetMap / Maps.me Style Map */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-sm space-y-3">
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMapLayer((prev) => (prev === 'street' ? 'satellite' : 'street'))}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{mapLayer === 'street' ? 'عرض القمر الصناعي' : 'خريطة الشوارع (OSM)'}</span>
              </button>

              {visiblePins.length > 0 && (
                <button
                  type="button"
                  onClick={fitAllTechnicians}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>عرض الكل ({visiblePins.length})</span>
                </button>
              )}
            </div>
          </div>

          <div
            ref={mapContainerRef}
            className="relative z-0 w-full h-[440px] sm:h-[540px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
          />
        </div>

        {/* Technicians Locations Sidebar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col max-h-[620px]">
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
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => focusOnTechnician(pin)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>عرض</span>
                          </button>
                          <a
                            href={`geo:${pin.lat},${pin.lng}?q=${pin.lat},${pin.lng}(${encodeURIComponent(tech.fullName)})`}
                            title="فتح في Maps.me أو تطبيق الخرائط بالهاتف"
                            className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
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
