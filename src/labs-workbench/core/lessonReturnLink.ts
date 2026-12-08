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
  const mirrorRoot = resolveMirrorRootBase(currentHref);
  if (safeReferrer && isTextbookUrl(safeReferrer)) {
    const base = new URL(safeReferrer.href);
    base.search = '';
    base.hash = '';
    if (!base.pathname.endsWith('/')) {
      base.pathname = base.pathname.replace(/\/[^/]+\.html$/i, '/');
      if (!base.pathname.endsWith('/')) base.pathname += '/';
    }
    return base.href;
  }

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
  const currentUrl = parseSafeHttpUrl(currentHref);
  const lessonBase = resolveNet05LessonBase(currentHref, safeReferrer);
  const rawMode =
    currentUrl?.searchParams.get('mode') ?? safeReferrer?.searchParams.get('mode') ?? null;
  const preservedMode =
    rawMode === 'practice' || rawMode === 'deep' || rawMode === 'base' ? rawMode : null;
  const rawTheme =
    currentUrl?.searchParams.get('theme') ?? safeReferrer?.searchParams.get('theme') ?? null;
  const preservedTheme = rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : null;

  const applyPreserved = (url: URL) => {
    if (preservedMode) url.searchParams.set('mode', preservedMode);
    if (preservedTheme) url.searchParams.set('theme', preservedTheme);
  };

  // § 5.3 grades its own VLSM exercise.
  if (paragraph === '5.3') {
    const lesson = new URL('vlsm.html', lessonBase);
    applyPreserved(lesson);
    lesson.hash = 'practice-53';
    return {
      href: lesson.href,
      label: '← К § 5.3',
      title: 'Вернуться к самостоятельной нарезке § 5.3',
      source: 'from-param',
      paragraph,
      fromId: 'net05-5.3',
      goal,
    };
  }

  if (paragraph === '5.4') {
    const lesson = new URL('special-ipv4.html', lessonBase);
    lesson.searchParams.set('section', paragraph);
    applyPreserved(lesson);
    return {
      href: lesson.href,
      label: '← К § 5.4',
      title: 'Вернуться к параграфу § 5.4 урока NET-05',
      source: 'from-param',
      paragraph,
      fromId: 'net05-5.4',
      goal,
    };
  }

  if (paragraph === '5.5') {
    const lesson = new URL('ipv6.html', lessonBase);
    applyPreserved(lesson);
    return {
      href: lesson.href,
      label: '← К § 5.5',
      title: 'Вернуться к параграфу § 5.5 урока NET-05',
      source: 'from-param',
      paragraph,
      fromId: 'net05-5.5',
      goal,
    };
  }

  const lesson = new URL(lessonBase);
  if (paragraph !== '5.1') {
    lesson.searchParams.set('section', paragraph);
  }
  applyPreserved(lesson);
  return {
    href: lesson.href,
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

export function resolveLessonReturnTarget(): LessonReturnTarget | null {
  if (typeof window === 'undefined') return null;

  const currentHref = window.location.href;
  const referrer = parseSafeHttpUrl(document.referrer);
  const safeReferrer = referrer?.origin === window.location.origin && isTextbookUrl(referrer) ? referrer : null;
  const params = new URLSearchParams(window.location.search);
  const rawFrom = params.get('from')?.trim() ?? '';
  const goal = parsePracticeGoal(params.get('goal'), DEFAULT_PRACTICE_GOAL);

  if (rawFrom) {
    const net05Match = NET05_FROM_PATTERN.exec(rawFrom);
    if (net05Match) {
      const target = buildNet05Target(net05Match[1], goal, currentHref, safeReferrer);
      return target;
    }

    const sys01Match = SYS01_FROM_PATTERN.exec(rawFrom);
    if (sys01Match) {
      const target = buildSys01Target(sys01Match[1], goal, currentHref);
      return target;
    }

    if (safeReferrer && SAFE_GENERIC_FROM_PATTERN.test(rawFrom)) {
      const target: LessonReturnTarget = {
        href: safeReferrer.href,
        label: '← К уроку',
        title: 'Вернуться к уроку',
        source: 'from-param',
        fromId: rawFrom,
        goal,
      };
      return target;
    }
  }

  if (safeReferrer) {
    const rawSection = new URLSearchParams(safeReferrer.search).get('section');
    const paragraph =
      rawSection && NET05_FROM_PATTERN.test(`net05-${rawSection}`) ? rawSection : '5.1';
    return {
      href: safeReferrer.href,
      label: `← К § ${paragraph}`,
      title: `Вернуться к параграфу § ${paragraph}`,
      source: 'referrer',
      paragraph,
      fromId: `net05-${paragraph}`,
    };
  }

  return null;
}
