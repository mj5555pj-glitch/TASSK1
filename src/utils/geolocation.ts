import { GeoPointRecord, LocationEventType } from '../types';

export type GeolocationFailureReason =
  | 'unsupported'
  | 'permission_denied'
  | 'position_unavailable'
  | 'timeout';

export class GeolocationRequiredError extends Error {
  reason: GeolocationFailureReason;

  constructor(reason: GeolocationFailureReason, message: string) {
    super(message);
    this.name = 'GeolocationRequiredError';
    this.reason = reason;
  }
}

export const LOCATION_REVOKED_EVENT = 'app-location-revoked';

export function emitLocationRevoked(reason: GeolocationFailureReason, message: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(LOCATION_REVOKED_EVENT, {
        detail: { reason, message },
      })
    );
  }
}

function requestPositionOnce(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new GeolocationRequiredError(
          'unsupported',
          'المتصفح أو الجهاز الحالي لا يدعم خدمة تحديد الموقع (GPS).'
        )
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function mapPositionError(err: unknown): GeolocationRequiredError {
  if (err instanceof GeolocationRequiredError) return err;

  const code = (err as GeolocationPositionError | undefined)?.code;
  if (code === 1) {
    return new GeolocationRequiredError(
      'permission_denied',
      'تم رفض إذن الوصول للموقع. لا يمكن تشغيل التطبيق أو تنفيذ أي مهمة دون تفعيل الموقع.'
    );
  }
  if (code === 2) {
    return new GeolocationRequiredError(
      'position_unavailable',
      'خدمة الموقع (GPS) متوقفة أو غير متاحة حالياً. يرجى تفعيل الموقع من إعدادات الجهاز.'
    );
  }
  if (code === 3) {
    return new GeolocationRequiredError(
      'timeout',
      'تعذر التقاط إحداثيات الموقع ضمن المهلة المحددة. يرجى التأكد من تفعيل GPS والمحاولة مجدداً.'
    );
  }

  return new GeolocationRequiredError(
    'position_unavailable',
    'يرجى تفعيل خدمة الموقع (GPS) والسماح للمتصفح بالوصول للمتابعة.'
  );
}

/**
 * Captures the user's current GPS coordinates.
 * Tries high-accuracy GPS first, falls back once to network/standard location if timed out/unavailable,
 * and emits LOCATION_REVOKED_EVENT if location access is denied or turned off.
 */
export async function captureCurrentGeolocation(
  meta?: {
    eventType?: LocationEventType;
    taskId?: string;
    taskNumber?: string;
    subscriberName?: string;
    actorId?: string;
    actorName?: string;
  },
  forceFresh: boolean = false
): Promise<GeoPointRecord> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    const err = new GeolocationRequiredError(
      'unsupported',
      'المتصفح أو الجهاز الحالي لا يدعم خدمة تحديد الموقع (GPS).'
    );
    emitLocationRevoked(err.reason, err.message);
    throw err;
  }

  let position: GeolocationPosition;
  try {
    position = await requestPositionOnce({
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: forceFresh ? 0 : 15000,
    });
  } catch (firstErr) {
    const mapped = mapPositionError(firstErr);
    if (mapped.reason === 'permission_denied' || mapped.reason === 'unsupported') {
      emitLocationRevoked(mapped.reason, mapped.message);
      throw mapped;
    }

    // Fallback once without strict high-accuracy requirement (useful indoors / laptops)
    try {
      position = await requestPositionOnce({
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: forceFresh ? 0 : 30000,
      });
    } catch (secondErr) {
      const finalErr = mapPositionError(secondErr);
      emitLocationRevoked(finalErr.reason, finalErr.message);
      throw finalErr;
    }
  }

  const record: GeoPointRecord = {
    lat: Number(position.coords.latitude.toFixed(6)),
    lng: Number(position.coords.longitude.toFixed(6)),
    accuracy:
      typeof position.coords.accuracy === 'number' && !isNaN(position.coords.accuracy)
        ? Math.round(position.coords.accuracy)
        : undefined,
    capturedAt: new Date().toISOString(),
  };

  if (meta?.eventType) record.eventType = meta.eventType;
  if (meta?.taskId) record.taskId = meta.taskId;
  if (meta?.taskNumber) record.taskNumber = meta.taskNumber;
  if (meta?.subscriberName) record.subscriberName = meta.subscriberName;
  if (meta?.actorId) record.actorId = meta.actorId;
  if (meta?.actorName) record.actorName = meta.actorName;

  return record;
}
