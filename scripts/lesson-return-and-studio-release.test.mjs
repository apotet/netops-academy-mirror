import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const outfile = resolve('scripts/.cache/lesson-return-and-studio-release.mjs');
mkdirSync(resolve('scripts/.cache'), { recursive: true });

await build({
  stdin: {
    contents: `
      export { resolveLessonReturnTarget } from './src/labs-workbench/core/lessonReturnLink';
      export { buildLessonReturnUrlWithPractice } from './src/labs-workbench/core/practiceProgress';
      export { resolveStudioTabParam } from './src/labs-workbench/LabsStudioApp';
      export { PRACTICE_HUB_CARDS, PracticeHubGrid } from './src/labs-workbench/components/PracticeHubGrid';
      export { LINUX_SCENARIO_CATALOG as LINUX_SCENARIOS } from './src/labs-workbench/engines/linuxEngine';
      export { LINUX_BEGINNER_ROUTE } from './src/labs-workbench/components/linuxBeginnerRoute';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  external: ['react', 'react-dom', 'react-dom/server', 'lucide-react', 'motion/react'],
  logLevel: 'silent',
});

const {
  resolveLessonReturnTarget,
  buildLessonReturnUrlWithPractice,
  resolveStudioTabParam,
  PRACTICE_HUB_CARDS,
  PracticeHubGrid,
  LINUX_SCENARIOS,
  LINUX_BEGINNER_ROUTE,
} = await import(pathToFileURL(outfile).href);

// 1. Network CLI hub card updated & 7 interactive labs only (zero practicums)
assert.equal(PRACTICE_HUB_CARDS.length, 7, 'Hub must expose exactly 7 interactive labs');
const cliCard = PRACTICE_HUB_CARDS.find((c) => c.id === 'network-cli');
assert.ok(cliCard, 'Network CLI card missing');
assert.equal(cliCard.metric, '56 сценариев · 7 Eltex MES · 3 смешанных');
assert.ok(cliCard.summary.includes('Eltex MES'), 'Summary must mention Eltex MES');
assert.ok(cliCard.summary.includes('LACP'), 'Summary must mention LACP');

const hubHtml = renderToStaticMarkup(
  React.createElement(PracticeHubGrid, { receiptCount: 3, onSelectLab() {} })
);
assert.ok(!hubHtml.includes('hub-practicums-heading'), 'Practicums section must be excluded from Hub');
assert.ok(!hubHtml.includes('data-practicum-tile'), 'Practicum tiles must be excluded from Hub');
assert.ok(!/практикум/i.test(hubHtml), 'Hub HTML must not mention practicums');

// 2. Old ?tab=practicums aliases fall back cleanly to hub (embedded) / null (standalone)
for (const alias of ['practicums', 'practicum', 'pilots']) {
  assert.equal(resolveStudioTabParam(alias, true), 'hub', `embedded ${alias} must resolve to hub`);
  assert.equal(resolveStudioTabParam(alias, false), null, `standalone ${alias} must resolve to null`);
}
assert.equal(resolveStudioTabParam('linux-lab', true), 'linux-lab');
assert.equal(resolveStudioTabParam('network-cli', true), 'network-cli');

// 3. Linux Lab integrity: 45 graded scenarios + 15-step Beginner route + Sandbox
assert.equal(LINUX_SCENARIOS.length, 45, 'Linux Lab must preserve all 45 graded scenarios');
assert.equal(LINUX_BEGINNER_ROUTE.length, 15, 'Linux Beginner route must preserve all 15 steps');

// 4. lessonReturnLink.ts across BOTH /netops-academy-mirror/ and /netops/
for (const basePath of ['/netops-academy-mirror/', '/netops/']) {
  const origin = 'https://apotet.github.io';

  // 4a. Linux Lab 5.3 -> § 5.4 (preserving mode=deep & theme=dark)
  const linux53To54Dark = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=linux-lab&lab=5.3&from=net05-5.4&mode=deep&theme=dark#practice`,
    basePath,
  });
  assert.ok(linux53To54Dark, `${basePath}: expected return target for Linux 5.3 -> § 5.4`);
  assert.equal(
    linux53To54Dark.href,
    `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=deep&theme=dark`,
    `${basePath}: exact § 5.4 return URL with mode=deep & theme=dark`
  );
  assert.equal(linux53To54Dark.label, '← К § 5.4');
  assert.equal(linux53To54Dark.fromId, 'net05-5.4');

  // Toggling theme inside Linux Lab updates theme while keeping mode=deep & /net-05/
  const afterThemeToggle = buildLessonReturnUrlWithPractice(linux53To54Dark.href, null, {
    paragraph: linux53To54Dark.paragraph,
    theme: 'light',
  });
  assert.equal(
    afterThemeToggle,
    `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=deep&theme=light`,
    `${basePath}: theme toggle must preserve section=5.4 & mode=deep`
  );

  // 4b. Mode & theme preserved from same-origin /net-05/ referrer when omitted from query
  const fromRef = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=linux-lab&lab=5.3&from=net05-5.4#practice`,
    referrer: `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=base&theme=dark`,
    basePath,
  });
  assert.equal(
    fromRef?.href,
    `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=base&theme=dark`,
    `${basePath}: must inherit mode & theme from same-origin /net-05/ referrer`
  );

  // 4c. Legacy net05-5-1-preview-v2 referrer normalizes to /net-05/
  const fromLegacyRef = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=linux-lab&lab=5.3&from=net05-5.4&mode=deep&theme=light#practice`,
    referrer: `${origin}${basePath}net05-5-1-preview-v2/special-ipv4.html?section=5.4`,
    basePath,
  });
  assert.equal(
    fromLegacyRef?.href,
    `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=deep&theme=light`,
    `${basePath}: legacy preview referrer must normalize to /net-05/`
  );

  // 4d. All NET-05 paragraphs (§ 5.1, § 5.2, § 5.3, § 5.5) and SYS-01 use configured basePath
  const p51 = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=ip-lab&from=net05-5.1&mode=practice&theme=dark#practice`,
    basePath,
  });
  assert.equal(p51?.href, `${origin}${basePath}net-05/?mode=practice&theme=dark`);

  const p52 = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=ip-lab&from=net05-5.2&theme=light#practice`,
    basePath,
  });
  assert.equal(p52?.href, `${origin}${basePath}net-05/?section=5.2&theme=light`);

  const p53 = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=ip-lab&from=net05-5.3&mode=deep&theme=dark#practice`,
    basePath,
  });
  assert.equal(p53?.href, `${origin}${basePath}net-05/vlsm.html?mode=deep&theme=dark#practice-53`);

  const p55 = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=ip-lab&from=net05-5.5&theme=dark#practice`,
    basePath,
  });
  assert.equal(p55?.href, `${origin}${basePath}net-05/ipv6.html?theme=dark`);

  const sys01 = resolveLessonReturnTarget({
    currentHref: `${origin}${basePath}?tab=linux-lab&from=sys01-1.2#practice`,
    basePath,
  });
  assert.equal(sys01?.href, `${origin}${basePath}#textbook`);
}

// 5. Same-origin cross-base referrer isolation (mirror -> prod & prod -> mirror)
{
  const origin = 'https://apotet.github.io';

  // 5a. Mirror -> Prod: Studio opened on /netops/ with referrer from /netops-academy-mirror/
  const mirrorToProd = resolveLessonReturnTarget({
    currentHref: `${origin}/netops/?tab=linux-lab&lab=5.3&from=net05-5.4&mode=deep&theme=dark#practice`,
    referrer: `${origin}/netops-academy-mirror/net-05/special-ipv4.html?section=5.4&mode=base&theme=light`,
    basePath: '/netops/',
  });
  assert.ok(mirrorToProd, 'mirror -> prod: expected return target inside /netops/');
  assert.equal(
    mirrorToProd.href,
    `${origin}/netops/net-05/special-ipv4.html?section=5.4&mode=deep&theme=dark`,
    'mirror -> prod: must stay in /netops/ and preserve mode & theme from current URL'
  );
  assert.equal(mirrorToProd.label, '← К § 5.4');

  // Foreign referrer must not leak mode/theme when omitted from current URL
  const mirrorToProdNoParams = resolveLessonReturnTarget({
    currentHref: `${origin}/netops/?tab=linux-lab&lab=5.3&from=net05-5.4#practice`,
    referrer: `${origin}/netops-academy-mirror/net-05/special-ipv4.html?section=5.4&mode=base&theme=light`,
    basePath: '/netops/',
  });
  assert.equal(
    mirrorToProdNoParams?.href,
    `${origin}/netops/net-05/special-ipv4.html?section=5.4`,
    'mirror -> prod: must ignore foreign referrer query params'
  );

  // Foreign referrer without from param or with generic from must be ignored
  assert.equal(
    resolveLessonReturnTarget({
      currentHref: `${origin}/netops/?tab=linux-lab&lab=5.3#practice`,
      referrer: `${origin}/netops-academy-mirror/net-05/special-ipv4.html?section=5.4`,
      basePath: '/netops/',
    }),
    null,
    'mirror -> prod: referrer-only from another base must be ignored'
  );
  assert.equal(
    resolveLessonReturnTarget({
      currentHref: `${origin}/netops/?tab=linux-lab&from=custom-lesson#practice`,
      referrer: `${origin}/netops-academy-mirror/net-05/special-ipv4.html?section=5.4`,
      basePath: '/netops/',
    }),
    null,
    'mirror -> prod: generic from with foreign referrer must be ignored'
  );

  // Segment-boundary guard: /netops-v2/ must NOT match /netops/
  const prefixCollision = resolveLessonReturnTarget({
    currentHref: `${origin}/netops/?tab=linux-lab&lab=5.3&from=net05-5.4&mode=practice&theme=light#practice`,
    referrer: `${origin}/netops-v2/net-05/special-ipv4.html?section=5.4&mode=deep&theme=dark`,
    basePath: '/netops/',
  });
  assert.equal(
    prefixCollision?.href,
    `${origin}/netops/net-05/special-ipv4.html?section=5.4&mode=practice&theme=light`,
    'segment boundary: /netops-v2/ must not match /netops/'
  );

  // 5b. Prod -> Mirror: Studio opened on /netops-academy-mirror/ with referrer from /netops/
  const prodToMirror = resolveLessonReturnTarget({
    currentHref: `${origin}/netops-academy-mirror/?tab=linux-lab&lab=5.3&from=net05-5.4&mode=deep&theme=dark#practice`,
    referrer: `${origin}/netops/net-05/special-ipv4.html?section=5.4&mode=base&theme=light`,
    basePath: '/netops-academy-mirror/',
  });
  assert.ok(prodToMirror, 'prod -> mirror: expected return target inside /netops-academy-mirror/');
  assert.equal(
    prodToMirror.href,
    `${origin}/netops-academy-mirror/net-05/special-ipv4.html?section=5.4&mode=deep&theme=dark`,
    'prod -> mirror: must stay in /netops-academy-mirror/ and preserve mode & theme from current URL'
  );

  assert.equal(
    resolveLessonReturnTarget({
      currentHref: `${origin}/netops-academy-mirror/?tab=linux-lab&lab=5.3#practice`,
      referrer: `${origin}/netops/net-05/special-ipv4.html?section=5.4`,
      basePath: '/netops-academy-mirror/',
    }),
    null,
    'prod -> mirror: referrer-only from another base must be ignored'
  );

  // 5c. Normal referrer-only return inside the SAME base still works for both bases
  for (const basePath of ['/netops-academy-mirror/', '/netops/']) {
    const sameBaseRefOnly = resolveLessonReturnTarget({
      currentHref: `${origin}${basePath}?tab=linux-lab&lab=5.3#practice`,
      referrer: `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=deep&theme=dark`,
      basePath,
    });
    assert.equal(
      sameBaseRefOnly?.href,
      `${origin}${basePath}net-05/special-ipv4.html?section=5.4&mode=deep&theme=dark`,
      `${basePath}: same-base referrer-only return must still work`
    );
    assert.equal(sameBaseRefOnly?.source, 'referrer');
  }
}

console.log('PASS: Network CLI card, practicums removal, Linux Lab 45/15/Sandbox, /net-05/ return links, and cross-base referrer isolation verified for both /netops-academy-mirror/ and /netops/');
