export function sqmToSqft(sqm: number): number {
  return sqm * 10.76391041671;
}

export function sqftToSqm(sqft: number): number {
  return sqft / 10.76391041671;
}

export function feetToMeters(ft: number): number {
  return ft * 0.3048;
}

export function metersToFeet(m: number): number {
  return m / 0.3048;
}

export function formatMeters(m: number, units: 'metric' | 'imperial'): string {
  if (units === 'imperial') return `${metersToFeet(m).toFixed(1)} ft`;
  return `${m.toFixed(2)} m`;
}

export function formatArea(sqm: number, units: 'metric' | 'imperial'): string {
  if (units === 'imperial') return `${sqmToSqft(sqm).toFixed(0)} sq ft`;
  return `${sqm.toFixed(1)} m²`;
}

export function formatINR(n: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(n));
}

export function formatLakhCrore(n: number): string {
  const sign = n < 0 ? '-' : '';
  const v = Math.abs(n);
  if (v >= 1e7) return `${sign}₹${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `${sign}₹${(v / 1e5).toFixed(2)} L`;
  return formatINR(n);
}
