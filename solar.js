/**
 * Astronomical solar ephemeris for Budapest XII., Eötvös út 47 (47.502° N, 18.968° E).
 * Uses NOAA solar position equations to return true compass azimuth (deg CW from North)
 * and solar altitude (deg above horizon), plus sunrise/sunset times for the selected date.
 */

export const SITE_LAT = 47.502;
export const SITE_LON = 18.968;

// The balcony and bedroom facade is plan +Y (viewer -Z).
// Use nominal northwest from the site reference, pending a surveyed bearing.
export const FACADE_AZIMUTH = 315;
export const MIDSUMMER = Object.freeze({month: 6, day: 21, tzOffset: 2});

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function dayOfYear(month, day, year = 2026) {
  const start = Date.UTC(year, 0, 0);
  const current = Date.UTC(year, month - 1, day);
  return Math.round((current - start) / 86400000);
}

/**
 * Compute solar altitude (deg), true compass azimuth (deg CW from North),
 * equation of time, declination, and sunrise/sunset hours (local clock time).
 */
export function computeSolarPosition(month, day, localHourDecimal, tzOffset = 1) {
  const doy = dayOfYear(month, day);
  // Fractional year gamma (radians)
  const gamma = (2 * Math.PI / 365) * (doy - 1 + (localHourDecimal - 12) / 24);

  // Equation of time (minutes)
  const eqtime = 229.18 * (
    0.000075 +
    0.001868 * Math.cos(gamma) -
    0.032077 * Math.sin(gamma) -
    0.014615 * Math.cos(2 * gamma) -
    0.040849 * Math.sin(2 * gamma)
  );

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const timeOffset = eqtime + 4 * SITE_LON - 60 * tzOffset;
  const tst = localHourDecimal * 60 + timeOffset; // true solar time (minutes)
  const haDeg = tst / 4 - 180;
  const ha = haDeg * DEG2RAD;
  const latRad = SITE_LAT * DEG2RAD;

  const cosZenith = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(ha))
  );
  const zenith = Math.acos(cosZenith);
  const altitudeDeg = 90 - zenith * RAD2DEG;

  // Azimuth clockwise from North (0 = N, 90 = E, 180 = S, 270 = W)
  const sinZ = Math.sin(zenith);
  let azimuthDeg = 180;
  if (sinZ > 1e-6) {
    const cosAz = (Math.sin(latRad) * cosZenith - Math.sin(decl)) / (Math.cos(latRad) * sinZ);
    const clampedCosAz = Math.max(-1, Math.min(1, cosAz));
    const acosDeg = Math.acos(clampedCosAz) * RAD2DEG;
    if (haDeg > 0) {
      azimuthDeg = (acosDeg + 180) % 360;
    } else {
      azimuthDeg = (540 - acosDeg) % 360;
    }
  }

  // Approximate sunrise & sunset for selected day (solar zenith = 90.833 deg)
  const zenithRise = 90.833 * DEG2RAD;
  const cosHaRise = Math.max(
    -1,
    Math.min(1, (Math.cos(zenithRise) / (Math.cos(latRad) * Math.cos(decl))) - Math.tan(latRad) * Math.tan(decl))
  );
  const haRiseDeg = Math.acos(cosHaRise) * RAD2DEG;
  const sunriseMin = 720 - 4 * (SITE_LON + haRiseDeg) - eqtime + 60 * tzOffset;
  const sunsetMin = 720 - 4 * (SITE_LON - haRiseDeg) - eqtime + 60 * tzOffset;

  return {
    altitudeDeg,
    azimuthDeg,
    sunriseHour: sunriseMin / 60,
    sunsetHour: sunsetMin / 60,
    tzLabel: tzOffset === 2 ? "CEST" : "CET",
  };
}

/**
 * Convert solar altitude and true compass azimuth into a Three.js unit vector
 * pointing from the origin toward the sun. northAxisAzimuth is the true
 * bearing represented by the model’s -Z axis.
 */
export function sunDirectionVector(altitudeDeg, azimuthDeg, northAxisAzimuth = 0) {
  const alt = altitudeDeg * DEG2RAD;
  const az = (azimuthDeg - northAxisAzimuth) * DEG2RAD;
  const cosAlt = Math.cos(alt);
  return {
    x: cosAlt * Math.sin(az),
    y: Math.sin(alt),
    z: -cosAlt * Math.cos(az),
  };
}

export function formatHour(hourDec) {
  const clamped = ((hourDec % 24) + 24) % 24;
  const hh = Math.floor(clamped);
  const mm = Math.floor((clamped - hh) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function compassLabel(deg) {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
}
