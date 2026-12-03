export const PRACTICE_PROGRESS_STORAGE_KEY = 'netops_practice_progress_v1';

export const DEFAULT_PRACTICE_GOAL = 5;

export interface PracticeProgressEntry {
  readonly solved: number;
  readonly target: number;
  readonly completed: boolean;
  readonly updatedAt: string;
}

export type PracticeProgressMap = Record<string, PracticeProgressEntry>;

export function parsePracticeGoal(raw: string | null | undefined, fallback = DEFAULT_PRACTICE_GOAL): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(20, parsed);
}

function normalizeEntry(raw: unknown): PracticeProgressEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<PracticeProgressEntry>;
  const target =
    typeof candidate.target === 'number' && Number.isFinite(candidate.target) && candidate.target >= 1
      ? Math.min(20, Math.floor(candidate.target))
      : DEFAULT_PRACTICE_GOAL;
  const solved =
    typeof candidate.solved === 'number' && Number.isFinite(candidate.solved) && candidate.solved >= 0
      ? Math.floor(candidate.solved)
      : 0;
  const completed = Boolean(candidate.completed) || solved >= target;
  const updatedAt =
    typeof candidate.updatedAt === 'string' && candidate.updatedAt
      ? candidate.updatedAt
      : new Date().toISOString();
  return { solved, target, completed, updatedAt };
}

export function readPracticeProgressMap(): PracticeProgressMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PRACTICE_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const map: PracticeProgressMap = {};
    for (const [key, val] of Object.entries(parsed)) {
      const normalized = normalizeEntry(val);
      if (normalized) map[key] = normalized;
    }
    return map;
  } catch {
    return {};
  }
}

export function readParagraphPracticeProgress(paragraphId: string): PracticeProgressEntry | null {
  if (!paragraphId) return null;
  const map = readPracticeProgressMap();
  return map[paragraphId] ?? null;
}

export function saveParagraphPracticeProgress(
  paragraphId: string,
  solved: number,
  target = DEFAULT_PRACTICE_GOAL
): PracticeProgressEntry {
  const safeTarget = Math.max(1, Math.min(20, Math.floor(target)));
  const safeSolved = Math.min(safeTarget, Math.max(0, Math.floor(solved)));
  const entry: PracticeProgressEntry = {
    solved: safeSolved,
    target: safeTarget,
    completed: safeSolved >= safeTarget,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && paragraphId) {
    try {
      const map = readPracticeProgressMap();
      map[paragraphId] = entry;
      window.localStorage.setItem(PRACTICE_PROGRESS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota or private browsing errors.
    }
  }

  return entry;
}

export function buildLessonReturnUrlWithPractice(
  baseHref: string,
  progress: PracticeProgressEntry | null,
  options?: {
    readonly paragraph?: string;
    readonly theme?: 'light' | 'dark';
  }
): string {
  try {
    const url = new URL(baseHref);
    if (options?.theme === 'dark' || options?.theme === 'light') {
      url.searchParams.set('theme', options.theme);
    }
    if (progress && progress.completed) {
      url.searchParams.set('practice', 'done');
      url.searchParams.set('solved', String(progress.target));
      if (options?.paragraph === '5.2' || url.searchParams.get('section') === '5.2') {
        url.hash = 'practice-52';
      }
    }
    return url.href;
  } catch {
    return baseHref;
  }
}
