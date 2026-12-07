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
  // § 5.3 grades its own VLSM exercise. IP Lab is only optional warm-up.
  if (paragraph === '5.3') {
    const root = resolveMirrorRootBase(currentHref);
    let lessonBase = root ? `${root}net05-5-1-preview-v2/` : DEFAULT_NET05_LESSON_URL;
    if (!root && safeReferrer && isTextbookUrl(safeReferrer)) {
      const refBase = new URL(safeReferrer.href);
      refBase.search = '';
      refBase.hash = '';
      refBase.pathname = refBase.pathname.replace(/\/[^/]+\.html$/i, '/');
      if (!refBase.pathname.endsWith('/')) refBase.pathname += '/';
      lessonBase = refBase.href;
    }
    const currentUrl = parseSafeHttpUrl(currentHref);
    const isDeep =
      currentUrl?.searchParams.get('mode') === 'deep' ||
      safeReferrer?.searchParams.get('mode') === 'deep';
    const modeQuery = isDeep ? '?mode=deep' : '';
    return {
      href: `${lessonBase}vlsm.html${modeQuery}#practice-53`,
      label: '← К § 5.3',
      title: 'Вернуться к самостоятельной нарезке § 5.3',
      source: 'from-param',
      paragraph,
    };
  }
  let href: string;
  const currentUrl = parseSafeHttpUrl(currentHref);
  if (paragraph === '5.4' && currentUrl?.searchParams.get('tab') === 'ip-lab') {
    const mirrorRoot = resolveMirrorRootBase(currentHref);
    const lesson = new URL(
      'special-ipv4.html',
      mirrorRoot ? `${mirrorRoot}net05-5-1-preview-v2/` : DEFAULT_NET05_LESSON_URL,
    );
    lesson.searchParams.set('section', paragraph);
    const mode = currentUrl.searchParams.get('mode');
    if (mode === 'practice' || mode === 'deep') lesson.searchParams.set('mode', mode);
    href = lesson.href;
  } else {
    const base = resolveNet05LessonBase(currentHref, safeReferrer);
    href = paragraph === '5.1' ? base : `${base}?section=${encodeURIComponent(paragraph)}`;
  }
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
