import type { GeneratedComponent } from '../types';

export const STORAGE_KEYS = {
  apiKey: 'rcg:apiKey',
  provider: 'rcg:provider',
  history: 'rcg:history',
  components: 'rcg:components',
} as const;

function isStoredComponent(item: unknown): item is Record<keyof GeneratedComponent, string> {
  if (typeof item !== 'object' || item === null) return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.prompt === 'string' &&
    typeof c.code === 'string' &&
    typeof c.createdAt === 'string' &&
    !Number.isNaN(new Date(c.createdAt).getTime())
  );
}

export function parseComponents(raw: unknown): GeneratedComponent[] {
  if (!Array.isArray(raw)) throw new Error('components must be an array');
  return raw
    .filter(isStoredComponent)
    .map((item) => ({ ...item, createdAt: new Date(item.createdAt) }));
}
