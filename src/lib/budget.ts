const BUDGET_KEY = 'pi-studio:session-budget-usd';

export const BUDGET_PRESETS: Array<{ label: string; value: number | null }> = [
  { label: '不限', value: null },
  { label: '$1', value: 1 },
  { label: '$5', value: 5 },
  { label: '$10', value: 10 },
];

export function readSessionBudget(): number | null {
  try {
    const raw = window.localStorage.getItem(BUDGET_KEY);
    if (!raw) return null;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSessionBudget(limit: number | null): void {
  try {
    if (limit == null || !Number.isFinite(limit) || limit <= 0) {
      window.localStorage.removeItem(BUDGET_KEY);
    } else {
      window.localStorage.setItem(BUDGET_KEY, String(limit));
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function budgetStatus(cost: number, limit: number | null): 'ok' | 'warning' | 'exceeded' {
  if (limit == null || limit <= 0 || cost <= 0) return 'ok';
  if (cost >= limit) return 'exceeded';
  if (cost >= limit * 0.8) return 'warning';
  return 'ok';
}
