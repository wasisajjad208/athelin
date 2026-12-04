export function startingRate(rates: { online_rate?: number; in_person_rate?: number }): number | null {
  const available = [rates.online_rate, rates.in_person_rate].filter((rate): rate is number => typeof rate === 'number' && Number.isFinite(rate) && rate > 0);
  return available.length ? Math.min(...available) : null;
}