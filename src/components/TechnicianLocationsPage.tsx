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
  MapPinOff,
  Navigation,
  Search,
  Clock,
  Users,
  Layers,
  Maximize2,
  ExternalLink,
  Shield,
  ShieldCheck,
  ClipboardCheck,
  Wallet,
  Settings,
  X,
  Wrench,
  Check,
  Loader2,
} from 'lucide-react';
import {
  ACCOUNT_ROLE_META,
  getAccountRoleLabel,
  getSupervisorLabel,
  getSupervisorType,
  isUserLocationTracked,
  SUPERVISOR_TYPE_META,
} from '../utils/permissions';
import { ActionSignatureFooter } from './ActionSignatureFooter';

interface Props {
  technicians: User[];
  supervisors?: User[];
  allUsers?: User[];
  currentUser?: User | null;
  canManageLocationSettings?: boolean;
  onToggleUserLocationTracking?: (userId: string, enabled: boolean) => Promise<void>;
}

interface StaffPinData {
  user: User;
  lat: number;
  lng: number;
  accuracy?: number;
  capturedAt: string;
}

type MapLayerMode = 'street' | 'satellite';
type RoleFilterMode = 'all' | 'technician' | 'supervisor' | 'other';
type SettingsFilterMode = 'all' | 'included' | 'excluded';

const DEFAULT_IRAQ_CENTER = { lat: 33.3152, lng: 44.3661 };
const ACTIVE_LOCATION_WINDOW_MINUTES = 15;

function getFreshnessStyle(ageMinutes: number | null, user: User) {
  if (user.role === 'supervisor') {
    const isAccounts = getSupervisorType(user) === 'accounts';
    const badgeClass =
      ageMinutes === null
        ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
        : ageMinutes <= 15
        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
        : ageMinutes <= 60
        ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30'
        : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';

    return {
      pillClasses: isAccounts
        ? 'bg-teal-700 border-white'
        : 'bg-violet-700 border-white',
      dotClasses: isAccounts
        ? 'bg-teal-500 border-teal-950'
        : 'bg-violet-500 border-violet-950',
      badgeClass,
    };
  }

  if (user.role === 'manager') {
    return {
      pillClasses: 'bg-amber-700 border-white',
      dotClasses: 'bg-amber-500 border-amber-950',
      badgeClass:
        ageMinutes === null
          ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
    };
  }

  if (user.role === 'follow_up') {
    return {
      pillClasses: 'bg-sky-700 border-white',
      dotClasses: 'bg-sky-500 border-sky-950',
      badgeClass:
        ageMinutes === null
          ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          : 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
    };
  }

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

function getMemberRoleShortLabel(user: User): string {
  if (user.role === 'supervisor') return SUPERVISOR_TYPE_META[getSupervisorType(user)].label;
  if (user.role === 'follow_up') return 'قسم المتابعة';
  if (user.role === 'manager') return 'مدير';
  return 'فني صيانة';
}

function buildMarkerIcon(item: StaffPinData, nowMs: number): L.DivIcon {
  const ageMinutes = getLocationAgeMinutes(item.capturedAt, nowMs);
  const ageLabel = formatRelativeLocationAge(item.capturedAt, nowMs);
  const style = getFreshnessStyle(ageMinutes, item.user);
  const showRoleTag = item.user.role !== 'technician';

  const wrapper = document.createElement('div');
  wrapper.className = 'flex flex-col items-center -translate-x-1/2 -translate-y-full select-none cursor-pointer';
  wrapper.dir = 'rtl';

  const pill = document.createElement('div');
  pill.className = `px-2.5 py-0.5 mb-1 rounded-full text-white text-[11px] font-bold shadow-md border whitespace-nowrap flex items-center gap-1 ${style.pillClasses}`;

  if (showRoleTag) {
    const roleTag = document.createElement('span');
    roleTag.className = 'bg-white/20 px-1.5 rounded text-[10px]';
    roleTag.textContent = getMemberRoleShortLabel(item.user);
    pill.append(roleTag);
  }

  const nameSpan = document.createElement('span');
  nameSpan.textContent = item.user.fullName;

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

function buildPopupElement(item: StaffPinData, nowMs: number): HTMLElement {
  const ageMinutes = getLocationAgeMinutes(item.capturedAt, nowMs);
  const ageLabel = formatRelativeLocationAge(item.capturedAt, nowMs);
  const style = getFreshnessStyle(ageMinutes, item.user);
  const isSupervisor = item.user.role === 'supervisor';
  const isAccountsSupervisor = isSupervisor && getSupervisorType(item.user) === 'accounts';

  const container = document.createElement('div');
  container.dir = 'rtl';
  container.className = 'text-right text-slate-900 space-y-2 min-w-[225px] font-sans';

  const header = document.createElement('div');
  header.className = 'flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'flex flex-col gap-0.5';

  const title = document.createElement('span');
  title.className = 'font-black text-xs text-slate-900';
  title.textContent = item.user.fullName;

  const roleLabel = document.createElement('span');
  roleLabel.className = isAccountsSupervisor
    ? 'text-[10px] font-bold text-teal-700'
    : isSupervisor
    ? 'text-[10px] font-bold text-violet-700'
    : item.user.role === 'manager'
    ? 'text-[10px] font-bold text-amber-700'
    : item.user.role === 'follow_up'
    ? 'text-[10px] font-bold text-sky-700'
    : 'text-[10px] font-bold text-blue-700';
  roleLabel.textContent = isSupervisor
    ? getSupervisorLabel(item.user)
    : getMemberRoleShortLabel(item.user);

  titleWrap.append(title, roleLabel);

  const badge = document.createElement('span');
  badge.className = `px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0 ${style.pillClasses}`;
  badge.textContent = ageLabel;

  header.append(titleWrap, badge);
  container.append(header);

  if (item.user.phone) {
    const phoneRow = document.createElement('div');
    phoneRow.className = 'text-[11px] text-slate-700 font-mono';
    phoneRow.dir = 'ltr';
    phoneRow.textContent = item.user.phone;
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
  mapsMeLink.href = `geo:${item.lat},${item.lng}?q=${item.lat},${item.lng}(${encodeURIComponent(item.user.fullName)})`;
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

export const TechnicianLocationsPage: React.FC<Props> = ({
  technicians,
  supervisors = [],
  allUsers,
  currentUser,
  canManageLocationSettings = false,
  onToggleUserLocationTracking,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilterMode>('all');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [mapLayer, setMapLayer] = useState<MapLayerMode>('street');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Settings modal state (include / exclude employees from location tracking)
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [settingsFilter, setSettingsFilter] = useState<SettingsFilterMode>('all');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersMapRef = useRef<Map<string, L.Marker>>(new Map());
  const hasInitialFitRef = useRef<boolean>(false);

  // Live relative time ticker every 15 seconds so expired pins (>15m) hide promptly
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const employeePool = useMemo(
    () => (allUsers && allUsers.length > 0 ? allUsers : [...supervisors, ...technicians]),
    [allUsers, supervisors, technicians]
  );

  // Staff currently included in location tracking
  const trackedStaff = useMemo(
    () => employeePool.filter((u) => isUserLocationTracked(u)),
    [employeePool]
  );

  const trackedTechniciansCount = useMemo(
    () => trackedStaff.filter((u) => u.role === 'technician').length,
    [trackedStaff]
  );
  const trackedSupervisorsCount = useMemo(
    () => trackedStaff.filter((u) => u.role === 'supervisor').length,
    [trackedStaff]
  );
  const trackedOtherCount = useMemo(
    () =>
      trackedStaff.filter((u) => u.role !== 'technician' && u.role !== 'supervisor').length,
    [trackedStaff]
  );

  const excludedCount = useMemo(
    () => employeePool.length - trackedStaff.length,
    [employeePool.length, trackedStaff.length]
  );

  const filteredSettingsUsers = useMemo(() => {
    const q = settingsSearch.trim().toLowerCase();
    return [...employeePool]
      .filter((u) => {
        const included = isUserLocationTracked(u);
        if (settingsFilter === 'included' && !included) return false;
        if (settingsFilter === 'excluded' && included) return false;
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q) ||
          (u.specialty || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const roleOrder: Record<User['role'], number> = {
          technician: 0,
          supervisor: 1,
          follow_up: 2,
          manager: 3,
          owner: 4,
        };
        if (roleOrder[a.role] !== roleOrder[b.role]) {
          return roleOrder[a.role] - roleOrder[b.role];
        }
        return a.fullName.localeCompare(b.fullName, 'ar');
      });
  }, [employeePool, settingsSearch, settingsFilter]);

  const handleToggleEmployee = async (member: User) => {
    if (!onToggleUserLocationTracking || togglingUserId) return;
    const nextEnabled = !isUserLocationTracked(member);
    setSettingsError(null);
    try {
      setTogglingUserId(member.id);
      await onToggleUserLocationTracking(member.id, nextEnabled);
    } catch (err) {
      console.error(err);
      setSettingsError('تعذر حفظ التغيير في قاعدة البيانات، يرجى المحاولة مرة أخرى.');
    } finally {
      setTogglingUserId(null);
    }
  };

  // Only keep locations captured within the last 15 minutes; older pins stay hidden until refreshed
  const allPins: StaffPinData[] = useMemo(() => {
    return trackedStaff
      .filter((u) => {
        if (
          !u.lastLocation ||
          typeof u.lastLocation.lat !== 'number' ||
          typeof u.lastLocation.lng !== 'number' ||
          isNaN(u.lastLocation.lat) ||
          isNaN(u.lastLocation.lng) ||
          !u.lastLocation.capturedAt
        ) {
          return false;
        }
        const ageMinutes = getLocationAgeMinutes(u.lastLocation.capturedAt, nowMs);
        return ageMinutes !== null && ageMinutes <= ACTIVE_LOCATION_WINDOW_MINUTES;
      })
      .map((u) => ({
        user: u,
        lat: u.lastLocation!.lat,
        lng: u.lastLocation!.lng,
        accuracy: u.lastLocation!.accuracy,
        capturedAt: u.lastLocation!.capturedAt,
      }));
  }, [trackedStaff, nowMs]);

  const activePinByUserId = useMemo(
    () => new Map(allPins.map((p) => [p.user.id, p])),
    [allPins]
  );

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = trackedStaff.filter((member) => {
      if (roleFilter === 'other') {
        if (member.role === 'technician' || member.role === 'supervisor') return false;
      } else if (roleFilter !== 'all' && member.role !== roleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        (member.phone || '').includes(searchQuery.trim())
      );
    });

    return [...list].sort((a, b) => {
      const aPin = activePinByUserId.get(a.id);
      const bPin = activePinByUserId.get(b.id);
      const aTime = aPin ? new Date(aPin.capturedAt).getTime() : 0;
      const bTime = bPin ? new Date(bPin.capturedAt).getTime() : 0;
      if (bTime !== aTime) return bTime - aTime;
      if (a.role !== b.role) return a.role === 'supervisor' ? -1 : 1;
      return a.fullName.localeCompare(b.fullName, 'ar');
    });
  }, [trackedStaff, activePinByUserId, searchQuery, roleFilter]);

  const visiblePins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPins.filter((p) => {
      if (roleFilter === 'other') {
        if (p.user.role === 'technician' || p.user.role === 'supervisor') return false;
      } else if (roleFilter !== 'all' && p.user.role !== roleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.user.fullName.toLowerCase().includes(q) ||
        (p.user.phone || '').includes(searchQuery.trim())
      );
    });
  }, [allPins, searchQuery, roleFilter]);

  const hiddenCount = trackedStaff.length - allPins.length;

  const supervisorsWithLocationCount = useMemo(
    () => allPins.filter((p) => p.user.role === 'supervisor').length,
    [allPins]
  );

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

  // Sync markers onto the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existing = markersMapRef.current;
    const activeIds = new Set(visiblePins.map((p) => p.user.id));

    for (const [id, marker] of existing.entries()) {
      if (!activeIds.has(id)) {
        map.removeLayer(marker);
        existing.delete(id);
      }
    }

    visiblePins.forEach((pin) => {
      const icon = buildMarkerIcon(pin, nowMs);
      const popupEl = buildPopupElement(pin, nowMs);
      const currentMarker = existing.get(pin.user.id);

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
          setSelectedUserId(pin.user.id);
        });

        existing.set(pin.user.id, marker);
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

    if (selectedUserId && !activeIds.has(selectedUserId)) {
      setSelectedUserId(null);
    }
  }, [visiblePins, nowMs, selectedUserId]);

  const focusOnMember = (pin: StaffPinData) => {
    setSelectedUserId(pin.user.id);
    const map = mapRef.current;
    if (!map) return;

    map.flyTo([pin.lat, pin.lng], 15, { duration: 0.65 });
    const marker = markersMapRef.current.get(pin.user.id);
    if (marker) {
      marker.openPopup();
    }
  };

  const fitAllMembers = () => {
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
                موقع الفنيين والمشرفين
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                تظهر فقط المواقع المحدّثة خلال آخر {ACTIVE_LOCATION_WINDOW_MINUTES} دقيقة — يختفي آخر موقع تلقائياً عند تجاوزها حتى يتم تحديثه
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
                <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  مواقع نشطة الآن
                </div>
                <div className="text-base font-black text-emerald-900 dark:text-white tabular-nums">
                  {allPins.length} / {trackedStaff.length}
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-600 dark:text-slate-300 font-semibold">
                  مخفي (دون موقع حديث)
                </div>
                <div className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                  {hiddenCount}
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/20">
                <div className="text-[10px] text-violet-700 dark:text-violet-300 font-semibold">
                  المشرفون النشطون
                </div>
                <div className="text-base font-black text-violet-900 dark:text-white tabular-nums">
                  {supervisorsWithLocationCount} / {trackedSupervisorsCount}
                </div>
              </div>
            </div>

            {canManageLocationSettings && onToggleUserLocationTracking && (
              <button
                type="button"
                onClick={() => {
                  setSettingsError(null);
                  setShowSettingsModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold shadow-sm transition-colors cursor-pointer shrink-0"
                title="إعدادات شمول واستبعاد الموظفين من تتبع الموقع"
              >
                <Settings className="w-4 h-4" />
                <span>إعدادات</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Map + Staff List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* OpenStreetMap / Maps.me Style Map */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold px-1">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-violet-700 dark:text-violet-300">
                <span className="w-2.5 h-2.5 rounded-full bg-violet-600 inline-block" />
                مسؤول صيانات
              </span>
              <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-300">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-600 inline-block" />
                مسؤول حسابات
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                فني نشط (آخر {ACTIVE_LOCATION_WINDOW_MINUTES} دقيقة)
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
                  onClick={fitAllMembers}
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

        {/* Staff Locations Sidebar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col max-h-[620px]">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>الفنيون والمشرفون ({trackedStaff.length})</span>
            </h2>

            <div className={`grid ${trackedOtherCount > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-1.5 text-[11px] font-bold`}>
              <button
                type="button"
                onClick={() => setRoleFilter('all')}
                className={`py-1.5 px-2 rounded-lg border transition-colors cursor-pointer tabular-nums ${
                  roleFilter === 'all'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                الكل ({trackedStaff.length})
              </button>
              <button
                type="button"
                onClick={() => setRoleFilter('technician')}
                className={`py-1.5 px-2 rounded-lg border transition-colors cursor-pointer tabular-nums ${
                  roleFilter === 'technician'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                الفنيون ({trackedTechniciansCount})
              </button>
              <button
                type="button"
                onClick={() => setRoleFilter('supervisor')}
                className={`py-1.5 px-2 rounded-lg border transition-colors cursor-pointer tabular-nums ${
                  roleFilter === 'supervisor'
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                المسؤولون ({trackedSupervisorsCount})
              </button>
              {trackedOtherCount > 0 && (
                <button
                  type="button"
                  onClick={() => setRoleFilter('other')}
                  className={`py-1.5 px-2 rounded-lg border transition-colors cursor-pointer tabular-nums ${
                    roleFilter === 'other'
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  آخرون ({trackedOtherCount})
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم أو الرقم..."
                className="w-full pr-8 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="mt-3 space-y-2.5 overflow-y-auto flex-1 pr-0.5">
            {filteredStaff.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                لا يوجد حسابات مطابقة للبحث.
              </div>
            ) : (
              filteredStaff.map((member) => {
                const pin = activePinByUserId.get(member.id);
                const ageMinutes = pin ? getLocationAgeMinutes(pin.capturedAt, nowMs) : null;
                const ageLabel = pin
                  ? formatRelativeLocationAge(pin.capturedAt, nowMs)
                  : 'بانتظار تحديث الموقع';
                const style = getFreshnessStyle(ageMinutes, member);
                const isSupervisor = member.role === 'supervisor';
                const supType = isSupervisor ? getSupervisorType(member) : null;
                const isAccountsSup = supType === 'accounts';

                return (
                  <div
                    key={member.id}
                    className={`p-3 rounded-xl border transition-all ${
                      selectedUserId === member.id
                        ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 dark:border-blue-500/40'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                            {member.fullName}
                          </span>
                          {isSupervisor ? (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${
                                isAccountsSup
                                  ? 'bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30'
                                  : 'bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/30'
                              }`}
                            >
                              {isAccountsSup ? (
                                <Wallet className="w-3 h-3" />
                              ) : (
                                <ShieldCheck className="w-3 h-3" />
                              )}
                              <span>{SUPERVISOR_TYPE_META[supType!].label}</span>
                            </span>
                          ) : member.role !== 'technician' ? (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${
                                ACCOUNT_ROLE_META[member.role].badgeClass
                              }`}
                            >
                              {member.role === 'manager' ? (
                                <Shield className="w-3 h-3" />
                              ) : (
                                <ClipboardCheck className="w-3 h-3" />
                              )}
                              <span>{getMemberRoleShortLabel(member)}</span>
                            </span>
                          ) : null}
                        </div>
                        {member.phone && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                            {member.phone}
                          </div>
                        )}
                      </div>

                      {pin ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => focusOnMember(pin)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>عرض</span>
                          </button>
                          <a
                            href={`geo:${pin.lat},${pin.lng}?q=${pin.lat},${pin.lng}(${encodeURIComponent(member.fullName)})`}
                            title="فتح في Maps.me أو تطبيق الخرائط بالهاتف"
                            className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ) : (
                        <span className="px-2 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] font-semibold shrink-0">
                          مخفي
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

                      {pin ? (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatArabicDateTime(pin.capturedAt)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          لم يُحدَّث خلال {ACTIVE_LOCATION_WINDOW_MINUTES} د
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

      {/* Location Tracking Inclusion Settings Modal */}
      {showSettingsModal && canManageLocationSettings && onToggleUserLocationTracking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-md">
          <div
            className="relative w-full max-w-[calc(100vw-1.25rem)] sm:max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-6 text-slate-900 dark:text-slate-100 max-h-[90vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
            dir="rtl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 flex items-center justify-center shrink-0">
                  <Settings className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                    إعدادات شمول الموظفين بالموقع
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate">
                    اختر من يُشمَل بتتبع الموقع والظهور على الخريطة أو يُزال منه
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                title="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {settingsError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-xs font-semibold text-rose-700 dark:text-rose-300 shrink-0">
                {settingsError}
              </div>
            )}

            {/* Filters & Search */}
            <div className="mt-4 space-y-2.5 shrink-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSettingsFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                    settingsFilter === 'all'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  الكل ({employeePool.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsFilter('included')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                    settingsFilter === 'included'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/25'
                  }`}
                >
                  مشمول بالموقع ({trackedStaff.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsFilter('excluded')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                    settingsFilter === 'excluded'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/25'
                  }`}
                >
                  مُزال من الموقع ({excludedCount})
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={settingsSearch}
                  onChange={(e) => setSettingsSearch(e.target.value)}
                  placeholder="بحث باسم الموظف، اسم المستخدم أو الهاتف..."
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Employees List */}
            <div className="mt-4 space-y-2 overflow-y-auto flex-1 pr-0.5">
              {filteredSettingsUsers.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800">
                  لا توجد حسابات مطابقة للتصفية الحالية.
                </div>
              ) : (
                filteredSettingsUsers.map((member) => {
                  const included = isUserLocationTracked(member);
                  const isSaving = togglingUserId === member.id;
                  const roleMeta = ACCOUNT_ROLE_META[member.role];
                  const isSup = member.role === 'supervisor';
                  const supType = isSup ? getSupervisorType(member) : null;
                  const badgeClass = isSup
                    ? SUPERVISOR_TYPE_META[supType!].badgeClass
                    : roleMeta.badgeClass;

                  return (
                    <div
                      key={member.id}
                      className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                        included
                          ? 'bg-emerald-50/60 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25'
                          : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                            {member.fullName}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${badgeClass}`}
                          >
                            {isSup ? (
                              supType === 'accounts' ? (
                                <Wallet className="w-3 h-3" />
                              ) : (
                                <ShieldCheck className="w-3 h-3" />
                              )
                            ) : member.role === 'manager' ? (
                              <Shield className="w-3 h-3" />
                            ) : member.role === 'follow_up' ? (
                              <ClipboardCheck className="w-3 h-3" />
                            ) : (
                              <Wrench className="w-3 h-3" />
                            )}
                            <span>{getMemberRoleShortLabel(member)}</span>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                          <span className="font-mono" dir="ltr">
                            @{member.username}
                          </span>
                          {member.phone && member.phone !== '—' && (
                            <span className="font-mono" dir="ltr">
                              · {member.phone}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleToggleEmployee(member)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all shrink-0 cursor-pointer disabled:opacity-60 ${
                          included
                            ? 'bg-emerald-600 hover:bg-rose-600 text-white border-emerald-600 hover:border-rose-600'
                            : 'bg-white dark:bg-slate-900 hover:bg-emerald-600 text-slate-700 dark:text-slate-200 hover:text-white border-slate-300 dark:border-slate-700 hover:border-emerald-600'
                        }`}
                        title={
                          included
                            ? 'اضغط لإزالة هذا الموظف من تتبع الموقع'
                            : 'اضغط لشمول هذا الموظف بتتبع الموقع'
                        }
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : included ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <MapPinOff className="w-3.5 h-3.5" />
                        )}
                        <span>{included ? 'مشمول' : 'مُزال'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0">
              {currentUser ? (
                <ActionSignatureFooter
                  items={[
                    {
                      label: 'التعديل بواسطة',
                      name: currentUser.fullName,
                      role: currentUser.role,
                      roleLabel: getAccountRoleLabel(currentUser.role, currentUser),
                      tone: 'emerald',
                    },
                  ]}
                />
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                تم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
