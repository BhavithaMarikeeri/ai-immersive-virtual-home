import type { Grade, RateRow } from './types';

const regions = ['Bengaluru', 'Mysuru', 'Mangaluru', 'Hubballi', 'Karnataka'];
const grades: { grade: Grade; rate: number }[] = [
  { grade: 'basic', rate: 1850 },
  { grade: 'standard', rate: 2550 },
  { grade: 'premium', rate: 3800 },
  { grade: 'luxury', rate: 5600 },
];

const regionFactor: Record<string, number> = {
  Bengaluru: 1,
  Mysuru: 0.9,
  Mangaluru: 0.94,
  Hubballi: 0.86,
  Karnataka: 0.92,
};

export const COST_RATES: RateRow[] = regions.flatMap((region) =>
  grades.map((g) => ({
    id: `${region}-${g.grade}`.toLowerCase(),
    region,
    grade: g.grade,
    ratePerSqft: Math.round(g.rate * (regionFactor[region] ?? 1)),
  })),
);

export function findRate(region: string, grade: Grade): RateRow {
  return (
    COST_RATES.find((r) => r.region === region && r.grade === grade) ??
    COST_RATES.find((r) => r.region === 'Bengaluru' && r.grade === grade) ??
    COST_RATES[1]
  );
}
