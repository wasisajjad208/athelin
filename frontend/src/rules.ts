export type RulesDocument = {
  version: string;
  updated_at: string;
  sections: { title: string; items: string[] }[];
};

const listeners = new Set<(version: string) => void>();
export function requireRulesReview(version: string) { listeners.forEach((listener) => listener(version)); }
export function onRulesReviewRequired(listener: (version: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}