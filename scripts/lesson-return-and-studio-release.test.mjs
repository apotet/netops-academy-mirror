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

console.log('PASS: Network CLI card, practicums removal, Linux Lab 45/15/Sandbox, and /net-05/ return links verified for both /netops-academy-mirror/ and /netops/');
