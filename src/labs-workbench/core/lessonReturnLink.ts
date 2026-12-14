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

export interface ResolveLessonReturnOptions {
  readonly currentHref?: string;
  readonly referrer?: string;
  readonly basePath?: string;
}

const NET05_DIR = 'net-05/';
const NET05_FROM_PATTERN = /^net05-(5\.[1-5])$/i;
const SYS01_FROM_PATTERN = /^sys01-(1\.[1-9])$/i;
const SAFE_GENERIC_FROM_PATTERN = /^[a-z0-9._-]{1,64}$/i;
const LEGACY_NET05_SEGMENT_PATTERN = /\/net05-5-1-preview(?:-v2)?(?:\/|$)/i;
const TEXTBOOK_PATH_PATTERN = /\/(net-05|net05-5-1-preview(?:-v2)?|net05-[a-z0-9._-]+)(?:\/|$)/i;

function normalizeBasePath(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '.' || trimmed === './') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function getConfiguredBasePath(): string {
  try {
    const envBase: string | undefined = import.meta.env.BASE_URL;
    return normalizeBasePath(envBase);
  } catch {
    return '/';
  }
}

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

function isPathWithinBase(pathname: string, basePath: string): boolean {
  const normalizedBase = normalizeBasePath(basePath);
  if (normalizedBase === '/') {
    return pathname.startsWith('/');
  }
  const baseWithoutTrailingSlash = normalizedBase.slice(0, -1);
  return pathname === baseWithoutTrailingSlash || pathname.startsWith(normalizedBase);
}

function resolveAppBasePath(currentUrl: URL | null, configuredBasePath: string): string {
  const basePath = normalizeBasePath(configuredBasePath);
  if (currentUrl && /\/gennady-labs-preview(?:\/|$)/i.test(currentUrl.pathname)) {
    return normalizeBasePath(
      currentUrl.pathname.replace(/\/gennady-labs-preview(?:\/.*)?$/i, '/')
    );
  }
  return basePath;
}

function resolveAppRootBase(currentHref: string, configuredBasePath: string): string {
  const currentUrl = parseSafeHttpUrl(currentHref);
  const appBasePath = resolveAppBasePath(currentUrl, configuredBasePath);
  if (!currentUrl) return appBasePath;
  return `${currentUrl.origin}${appBasePath}`;
}

function resolveNet05LessonBase(
  currentHref: string,
  safeReferrer: URL | null,
  configuredBasePath: string
): string {
  const appRoot = resolveAppRootBase(currentHref, configuredBasePath);

  if (safeReferrer && isTextbookUrl(safeReferrer) && !LEGACY_NET05_SEGMENT_PATTERN.test(safeReferrer.pathname)) {
    const base = new URL(safeReferrer.href);
    base.search = '';
    base.hash = '';
    if (!base.pathname.endsWith('/')) {
      base.pathname = base.pathname.replace(/\/[^/]+\.html$/i, '/');
      if (!base.pathname.endsWith('/')) base.pathname += '/';
    }
    return base.href;
  }

  return `${appRoot}${NET05_DIR}`;
}

function resolveRelativeToBase(fileName: string, lessonBase: string): URL {
  if (/^https?:\/\//i.test(lessonBase)) {
    return new URL(fileName, lessonBase);
  }
  return new URL(fileName, `https://app.local${normalizeBasePath(lessonBase)}`);
}

function formatHref(url: URL, isAbsoluteBase: boolean): string {
  return isAbsoluteBase ? url.href : `${url.pathname}${url.search}${url.hash}`;
}

function buildNet05Target(
  paragraph: string,
  goal: number,
  currentHref: string,
  safeReferrer: URL | null,
  configuredBasePath: string
): LessonReturnTarget {
  const currentUrl = parseSafeHttpUrl(currentHref);
  const lessonBase = resolveNet05LessonBase(currentHref, safeReferrer, configuredBasePath);
  const isAbsoluteBase = /^https?:\/\//i.test(lessonBase);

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
    const lesson = resolveRelativeToBase('vlsm.html', lessonBase);
    applyPreserved(lesson);
    lesson.hash = 'practice-53';
    return {
      href: formatHref(lesson, isAbsoluteBase),
      label: '← К § 5.3',
      title: 'Вернуться к самостоятельной нарезке § 5.3',
      source: 'from-param',
      paragraph,
      fromId: 'net05-5.3',
      goal,
    };
  }

  if (paragraph === '5.4') {
    const lesson = resolveRelativeToBase('special-ipv4.html', lessonBase);
    lesson.searchParams.set('section', paragraph);
    applyPreserved(lesson);
    return {
      href: formatHref(lesson, isAbsoluteBase),
      label: '← К § 5.4',
      title: 'Вернуться к параграфу § 5.4 урока NET-05',
      source: 'from-param',
      paragraph,
      fromId: 'net05-5.4',
      goal,
    };
  }

  if (paragraph === '5.5') {
    const lesson = resolveRelativeToBase('ipv6.html', lessonBase);
    applyPreserved(lesson);
    return {
      href: formatHref(lesson, isAbsoluteBase),
      label: '← К § 5.5',
      title: 'Вернуться к параграфу § 5.5 урока NET-05',
      source: 'from-param',
      paragraph,
      fromId: 'net05-5.5',
      goal,
    };
  }

  const lesson = resolveRelativeToBase('', lessonBase);
  if (paragraph !== '5.1') {
    lesson.searchParams.set('section', paragraph);
  }
  applyPreserved(lesson);
  return {
    href: formatHref(lesson, isAbsoluteBase),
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
  currentHref: string,
  configuredBasePath: string
): LessonReturnTarget {
  const appRoot = resolveAppRootBase(currentHref, configuredBasePath);
  return {
    href: `${appRoot}#textbook`,
    label: `← К § ${paragraph}`,
    title: `Вернуться к главе SYS-01 (§ ${paragraph}) в учебнике`,
    source: 'from-param',
    paragraph,
    fromId: `sys01-${paragraph}`,
    goal,
  };
}

export function resolveLessonReturnTarget(
  options?: ResolveLessonReturnOptions
): LessonReturnTarget | null {
  const currentHref =
    options?.currentHref ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!currentHref) return null;

  const currentUrl = parseSafeHttpUrl(currentHref);
  if (!currentUrl) return null;

  const configuredBasePath = normalizeBasePath(options?.basePath ?? getConfiguredBasePath());
  const appBasePath = resolveAppBasePath(currentUrl, configuredBasePath);
  const rawReferrer =
    options?.referrer ?? (typeof document !== 'undefined' ? document.referrer : '');
  const referrer = parseSafeHttpUrl(rawReferrer);
  const safeReferrer =
    referrer &&
    referrer.origin === currentUrl.origin &&
    isPathWithinBase(referrer.pathname, appBasePath) &&
    isTextbookUrl(referrer)
      ? referrer
      : null;

  const params = currentUrl.searchParams;
  const rawFrom = params.get('from')?.trim() ?? '';
  const goal = parsePracticeGoal(params.get('goal'), DEFAULT_PRACTICE_GOAL);

  if (rawFrom) {
    const net05Match = NET05_FROM_PATTERN.exec(rawFrom);
    if (net05Match) {
      return buildNet05Target(net05Match[1], goal, currentHref, safeReferrer, configuredBasePath);
    }

    const sys01Match = SYS01_FROM_PATTERN.exec(rawFrom);
    if (sys01Match) {
      return buildSys01Target(sys01Match[1], goal, currentHref, configuredBasePath);
    }

    if (safeReferrer && SAFE_GENERIC_FROM_PATTERN.test(rawFrom)) {
      return {
        href: safeReferrer.href,
        label: '← К уроку',
        title: 'Вернуться к уроку',
        source: 'from-param',
        fromId: rawFrom,
        goal,
      };
    }
  }

  if (safeReferrer) {
    const rawSection = safeReferrer.searchParams.get('section');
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
