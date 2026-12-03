import { DEFAULT_PRACTICE_GOAL, parsePracticeGoal } from './practiceProgress';

export interface LessonReturnTarget {
  readonly href: string;
  readonly label: string;
  readonly title: string;
  readonly source: 'from-param' | 'referrer';
  readonly paragraph?: string;
  readonly fromId?: string;
  readonly goal?: number;
}

const STORAGE_KEY = 'netops_labs_lesson_return_v1';
const DEFAULT_NET05_LESSON_URL =
  'https://apotet.github.io/netops-academy-mirror/net05-5-1-preview-v2/';

const NET05_FROM_PATTERN = /^net05-(5\.[1-5])$/i;
const SYS01_FROM_PATTERN = /^sys01-(1\.[1-9])$/i;
const SAFE_GENERIC_FROM_PATTERN = /^[a-z0-9._-]{1,64}$/i;
const TEXTBOOK_PATH_PATTERN = /\/(net05-5-1-preview(?:-v2)?|net05-[a-z0-9._-]+)(?:\/|$)/i;

function parseSafeHttpUrl(raw: string | null | undefined): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

function isTextbookUrl(url: URL): boolean {
  if (/\/gennady-labs-preview(?:\/|$)/i.test(url.pathname)) return false;
  return TEXTBOOK_PATH_PATTERN.test(url.pathname);
}

function resolveMirrorRootBase(currentHref: string): string | null {
  const currentUrl = parseSafeHttpUrl(currentHref);
  if (!currentUrl) return null;
  if (/\/gennady-labs-preview(?:\/|$)/i.test(currentUrl.pathname)) {
    const rootPath = currentUrl.pathname.replace(/\/gennady-labs-preview(?:\/.*)?$/i, '/');
    return `${currentUrl.origin}${rootPath}`;
  }
  if (/\/netops-academy-mirror(?:\/|$)/i.test(currentUrl.pathname)) {
    const rootPath = currentUrl.pathname.replace(/(\/netops-academy-mirror)(?:\/.*)?$/i, '$1/');
    return `${currentUrl.origin}${rootPath}`;
  }
  return null;
}

function resolveNet05LessonBase(currentHref: string, safeReferrer: URL | null): string {
  if (safeReferrer && isTextbookUrl(safeReferrer)) {
    const base = new URL(safeReferrer.href);
    base.search = '';
    base.hash = '';
    if (!base.pathname.endsWith('/')) {
      base.pathname = base.pathname.replace(/\/index\.html$/i, '/');
      if (!base.pathname.endsWith('/')) base.pathname += '/';
    }
    return base.href;
  }

  const mirrorRoot = resolveMirrorRootBase(currentHref);
  if (mirrorRoot) {
    return `${mirrorRoot}net05-5-1-preview-v2/`;
  }

  return DEFAULT_NET05_LESSON_URL;
}

function buildNet05Target(
  paragraph: string,
  goal: number,
  currentHref: string,
  safeReferrer: URL | null
): LessonReturnTarget {
  const base = resolveNet05LessonBase(currentHref, safeReferrer);
  const href =
    paragraph === '5.1' ? base : `${base}?section=${encodeURIComponent(paragraph)}`;
  return {
    href,
    label: `← К § ${paragraph}`,
    title: `Вернуться к параграфу § ${paragraph} урока NET-05`,
    source: 'from-param',
    paragraph,
    fromId: `net05-${paragraph}`,
    goal,
  };
}

function buildSys01Target(
  paragraph: string,
  goal: number,
  currentHref: string
): LessonReturnTarget {
  const mirrorRoot = resolveMirrorRootBase(currentHref) ?? 'https://apotet.github.io/netops-academy-mirror/';
  return {
    href: `${mirrorRoot}#textbook`,
    label: `← К § ${paragraph}`,
    title: `Вернуться к главе SYS-01 (§ ${paragraph}) в учебнике`,
    source: 'from-param',
    paragraph,
    fromId: `sys01-${paragraph}`,
    goal,
  };
}

function readStoredReturnTarget(): LessonReturnTarget | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LessonReturnTarget> | null;
    if (!parsed || typeof parsed.href !== 'string' || typeof parsed.label !== 'string') {
      return null;
    }
    const safeUrl = parseSafeHttpUrl(parsed.href);
    if (!safeUrl) return null;
    const paragraph = typeof parsed.paragraph === 'string' ? parsed.paragraph : undefined;
    const fromId =
      typeof parsed.fromId === 'string'
        ? parsed.fromId
        : paragraph
        ? `net05-${paragraph}`
        : undefined;
    const goal =
      typeof parsed.goal === 'number' && Number.isFinite(parsed.goal) && parsed.goal >= 1
        ? Math.min(20, Math.floor(parsed.goal))
        : fromId
        ? DEFAULT_PRACTICE_GOAL
        : undefined;
    return {
      href: safeUrl.href,
      label: parsed.label,
      title: typeof parsed.title === 'string' ? parsed.title : parsed.label,
      source: parsed.source === 'referrer' ? 'referrer' : 'from-param',
      paragraph,
      fromId,
      goal,
    };
  } catch {
    return null;
  }
}

function writeStoredReturnTarget(target: LessonReturnTarget): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(target));
  } catch {
    // Ignore storage unavailability in private/sandboxed browsing contexts.
  }
}

export function resolveLessonReturnTarget(): LessonReturnTarget | null {
  if (typeof window === 'undefined') return null;

  const currentHref = window.location.href;
  const safeReferrer = parseSafeHttpUrl(document.referrer);
  const params = new URLSearchParams(window.location.search);
  const rawFrom = params.get('from')?.trim() ?? '';
  const goal = parsePracticeGoal(params.get('goal'), DEFAULT_PRACTICE_GOAL);

  if (rawFrom) {
    const net05Match = NET05_FROM_PATTERN.exec(rawFrom);
    if (net05Match) {
      const target = buildNet05Target(net05Match[1], goal, currentHref, safeReferrer);
      writeStoredReturnTarget(target);
      return target;
    }

    const sys01Match = SYS01_FROM_PATTERN.exec(rawFrom);
    if (sys01Match) {
      const target = buildSys01Target(sys01Match[1], goal, currentHref);
      writeStoredReturnTarget(target);
      return target;
    }

    if (SAFE_GENERIC_FROM_PATTERN.test(rawFrom)) {
      const href =
        safeReferrer && isTextbookUrl(safeReferrer)
          ? safeReferrer.href
          : resolveNet05LessonBase(currentHref, null);
      const target: LessonReturnTarget = {
        href,
        label: '← К уроку',
        title: 'Вернуться к уроку',
        source: 'from-param',
        fromId: rawFrom,
        goal,
      };
      writeStoredReturnTarget(target);
      return target;
    }
  }

  if (safeReferrer && isTextbookUrl(safeReferrer)) {
    const target: LessonReturnTarget = {
      href: safeReferrer.href,
      label: '← Учебник',
      title: 'Вернуться в учебник',
      source: 'referrer',
    };
    writeStoredReturnTarget(target);
    return target;
  }

  return readStoredReturnTarget();
}
