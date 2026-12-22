import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const program = (path: string): string =>
  readFileSync(new URL(`../python/${path}`, import.meta.url), 'utf8');

/* ---------- This lab ---------- */

const LAB = {
  kind: 'Recover',
  level: 'Advanced',
  kit: 'lattice-ibe-python-kit.zip',
  reading: '#further-reading',
  readingItems: 4,
  define: 'def recover(oracle) -> tuple[list[int], list[int]]:',
  /** Programs that break a rule of the game, and words the error must contain. */
  misuse: [
    { body: 'return oracle.info("please")["u"]', says: /nothing between the parentheses/ },
    { body: 'return [oracle.info() for _ in range(9)][0]', says: /at most 8 calls/ },
    { body: 'return 7', says: /must return two lists: return key, bits/ },
    { body: 'return [0, 0, 0, 0]', says: /returned a list of 4 items/ },
    { body: 'return [0, 0, 0, 0], [0] * 15', says: /bits must be a list of 16 numbers/ },
    { body: 'return [0, 0, 0, 5000], [0] * 16', says: /key\[3\] must be a whole number from -4093 to 4093/ },
    { body: 'return [0, 0, 0, 0], [True] * 16', says: /not True or False/ },
    { body: 'return [0, 0, 0, 0], bytes(16)', says: /Your bits are bytes/ },
  ],
};

/**
 * The control is the solution with its search removed: it decodes with the zero key. That key fits
 * only the target u = (0, 0), which a fresh identity hits with probability 1/4093², so it never wins.
 */
const EXERCISES = [
  {
    id: 'lattice-ibe-public-search',
    starter: program('starters/public_search.py'),
    solution: program('solutions/public_search.py'),
    control: program('solutions/public_search.py').replace('key = short_key(A, q, u)', 'key = [0, 0, 0, 0]'),
    controlSays: 'The key does not fit this identity',
  },
];

/**
 * Classroom step 3: linear algebra alone. Its key always fits, but it is short in only about 1 game
 * in 8, so each game ends with one of exactly two titles.
 */
const LINEAR_ALGEBRA_ONLY = `${LAB.define}
    info = oracle.info()
    A, q, u = info["A"], info["q"], info["u"]
    inverse = pow((A[0][0] * A[1][1] - A[0][1] * A[1][0]) % q, -1, q)
    e1 = inverse * (A[1][1] * u[0] - A[0][1] * u[1]) % q
    e2 = inverse * (A[0][0] * u[1] - A[1][0] * u[0]) % q
    key = [e - q if e > q // 2 else e for e in (e1, e2)] + [0, 0]
    bits = []
    for ciphertext in info["ciphertexts"]:
        value = (ciphertext["c"] - sum(e * x for e, x in zip(key, ciphertext["p"]))) % q
        bits.append(0 if min(value, q - value) <= abs(value - q // 2) else 1)
    return key, bits
`;

test('the control really removes the search', () => {
  for (const exercise of EXERCISES) {
    expect(exercise.control).not.toBe(exercise.solution);
    expect(exercise.control).toContain('key = [0, 0, 0, 0]');
  }
});

test('linear algebra alone always fits, and wins only when its key is short', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#challenge');
  await page.locator('#student-code').fill(LINEAR_ALGEBRA_ONLY);
  const state = page.locator('#student-state');
  for (let game = 1; game <= 3; game += 1) {
    const previous = (await state.getAttribute('data-run-id')) ?? '';
    await page.locator('#student-step').click();
    await expect(state).not.toHaveAttribute('data-run-id', previous, RUNTIME);
    await expect(state).toHaveAttribute('data-state', 'step', RUNTIME);
    await expect(page.locator('#student-trial strong')).toHaveText(/^(All 16 bits decrypted|The key fits, but it is too long)$/);
  }
});

test('the quick reference names the return type of this exercise', async ({ page }) => {
  await page.goto('./#challenge');
  await page.locator('#student-python-reference summary').click();
  const reference = page.locator('#student-python-reference ul');
  await expect(reference).toContainText('recover(oracle) returns two lists: return key, bits');
  await expect(reference).not.toContainText('recover returns bytes');
  await expect(reference).not.toContainText('byte format on the card');
});

test('a Challenge link lands on the panel after the exhibits have appeared', async ({ page, context }) => {
  await page.goto('./#challenge');
  await expect(page.locator('#results')).toBeVisible();
  await expect(page.locator('#challenge h2').first()).toBeInViewport();
  // The page scrolls smoothly, so wait for the panel's top to settle just below the sticky header.
  const top = (): Promise<number> => page.locator('#challenge').evaluate((node) => node.getBoundingClientRect().top);
  await expect.poll(top).toBeLessThan(200);
  expect(await top()).toBeGreaterThanOrEqual(0);

  await page.locator('#student-code').fill(EXERCISES[0]!.control);
  await page.locator('#student-share').click();
  const link = await page.locator('#student-share-link').evaluate((node) =>
    (node as HTMLInputElement).value || (node as HTMLAnchorElement).href || node.textContent || '',
  );
  const shared = await context.newPage();
  await shared.goto(link);
  await expect(shared.locator('#student-code')).toHaveValue(EXERCISES[0]!.control);
  await expect(shared.locator('#challenge h2').first()).toBeInViewport();
  await shared.close();
});

/* ---------- The same in every lab ---------- */

const FIRST = EXERCISES[0]!;
const RUNTIME = { timeout: 120_000 };

/** Start a run and wait for that run, not an earlier one, to finish. */
async function run(page: Page, source: string, trials = 10): Promise<string> {
  const state = page.locator('#student-state');
  const previous = await state.getAttribute('data-run-id');
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(state).not.toHaveAttribute('data-run-id', previous ?? '', RUNTIME);
  await expect(state).toHaveAttribute('data-state', /^(complete|error)$/, RUNTIME);
  return (await state.getAttribute('data-state'))!;
}

async function wins(page: Page, source: string, trials = 10): Promise<number> {
  const state = await run(page, source, trials);
  expect(state, await page.locator('#student-state').innerText()).toBe('complete');
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

async function expectError(page: Page, source: string, says: string | RegExp): Promise<void> {
  expect(await run(page, source)).toBe('error');
  await expect(page.locator('#student-state')).toContainText(says);
  await expect(page.locator('#student-wins')).toHaveText('0');
}

test.describe('Python Challenge', () => {
  test.describe.configure({ timeout: 180_000 });

  test('the panel has the shared layout and loads no Python before the first run', async ({ page }) => {
    const runtimeRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) runtimeRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await page.locator('.challenge-callout a').click();
    await expect(page).toHaveURL(/#challenge$/);
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await expect(page.locator('#challenge h2').first()).toBeInViewport();
    await expect(page.locator('.challenge-kind')).toHaveText(LAB.kind);
    await expect(page.locator('.challenge-level')).toHaveText(LAB.level);
    // The panel stands after every exhibit and before the page's footer and its reading list.
    expect(await page.evaluate((reading) => {
      const panel = document.querySelector('#challenge')!;
      const before = (selector: string) =>
        Boolean(panel.compareDocumentPosition(document.querySelector(selector)!) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { count: document.querySelectorAll('#challenge').length, footer: before('footer'), reading: before(reading) };
    }, LAB.reading)).toEqual({ count: 1, footer: true, reading: true });
    // The reading list keeps every entry that it had. Later additions are welcome.
    expect(await page.locator(`${LAB.reading} li`).count()).toBeGreaterThanOrEqual(LAB.readingItems);
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.10.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);

    for (const exercise of EXERCISES) {
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      await expect(page.locator('#student-code')).toHaveValue(exercise.starter);
      expect(exercise.starter).toContain(LAB.define);
    }
    const kit = page.locator('#student-python-kit a');
    await expect(kit).toHaveAttribute('href', LAB.kit);
    const file = await page.request.get(new URL(LAB.kit, page.url()).href);
    expect(file.status()).toBe(200);
    expect((await file.body()).subarray(0, 2).toString()).toBe('PK');
    expect(runtimeRequests).toEqual([]);
  });

  test('earlier Challenge links open the same panel', async ({ page }) => {
    for (const anchor of ['student-adversary', 'attack-challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#challenge h2').first()).toBeInViewport();
    }
    await page.evaluate(() => { location.hash = '#attack-challenge'; });
    await expect(page).toHaveURL(/#challenge$/);
  });

  for (const exercise of EXERCISES) {
    test(`${exercise.id}: the solution wins every game, the starter and the control win none`, async ({ page }) => {
      await page.goto('./#challenge');
      if (EXERCISES.length > 1) await page.locator('#student-exercise').selectOption(exercise.id);
      expect(await wins(page, exercise.starter)).toBe(0);
      expect(await wins(page, exercise.control)).toBe(0);
      await expect(page.locator('#student-trial')).toContainText(exercise.controlSays);
      expect(await wins(page, exercise.solution)).toBe(10);
      await expect(page.locator('#student-success')).toHaveText(/100/);

      // The solution on the page is the program that was just measured.
      await page.locator('#student-worked summary').click();
      await expect(page.locator('#student-worked-code')).toHaveText(exercise.solution);
      await page.locator('#student-load-worked').click();
      await expect(page.locator('#student-code')).toHaveValue(exercise.solution);
    });
  }

  test('a result stays until the program really changes, and every run is new', async ({ page }) => {
    await page.goto('./#challenge');
    const state = page.locator('#student-state');
    expect(await wins(page, FIRST.solution)).toBe(10);
    const first = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(state).toHaveAttribute('data-state', 'complete');
    await expect(state).toHaveAttribute('data-run-id', first);

    await page.locator('#student-code').fill(`${FIRST.solution}\n# a real change\n`);
    await expect(state).toHaveAttribute('data-state', 'retired');
    await expect(state).toContainText('Run again');

    await page.locator('#student-run').click();
    await expect(state).not.toHaveAttribute('data-run-id', first);
    const second = (await state.getAttribute('data-run-id'))!;
    await page.locator('#student-run').dispatchEvent('click');
    await expect(state).toHaveAttribute('data-state', 'complete', RUNTIME);
    await expect(state).toHaveAttribute('data-run-id', second);
  });

  test('breaking a rule of the game is an error, never a win, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    for (const { body, says } of LAB.misuse) {
      await expectError(page, `${LAB.define}\n    ${body}\n`, says);
    }
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('exceptions, missing answers and endless loops are named, and the next run is clean', async ({ page }) => {
    await page.goto('./#challenge');
    await expectError(page, `${LAB.define}\n    raise RuntimeError("student marker")\n`, 'student marker');
    await expectError(page, `${LAB.define}\n    pass\n`, 'finished without returning anything');
    await expectError(page, `${LAB.define}\n    while True:\n        pass\n`, 'exceeded its 4000 ms time limit');
    expect(await wins(page, FIRST.solution)).toBe(10);
  });

  test('when Python cannot load, the page says so and still offers the kit', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.abort());
    await page.goto('./#challenge');
    await expectError(page, FIRST.solution, 'Python could not be loaded');
    await expect(page.locator('#student-python-kit a')).toBeVisible();
  });

  test('shared links carry the program without running it, and bad links are refused', async ({ page, context }) => {
    await page.goto('./#challenge');
    await page.locator('#student-code').fill(FIRST.control);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').evaluate((node) =>
      (node as HTMLInputElement).value || (node as HTMLAnchorElement).href || node.textContent || '',
    );
    expect(link).toContain('#share=');

    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${FIRST.control}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
    await expect(page.locator('#student-share-link')).toBeHidden();

    for (const [url, opened] of [[link, true], [`${page.url().split('#')[0]}#share=not-really-base64!!`, false]] as const) {
      const other = await context.newPage();
      const requested: string[] = [];
      other.on('request', (request) => requested.push(request.url()));
      await other.goto(url);
      if (opened) await expect(other.locator('#student-code')).toHaveValue(FIRST.control);
      else await expect(other.locator('#student-share-status')).toContainText('damaged');
      await expect(other.locator('#student-completed')).toHaveText('0');
      expect(requested.some((request) => request.includes('/pyodide/'))).toBe(false);
      await other.close();
    }
  });

  for (const [name, width] of [['desktop', 1280], ['phone', 380], ['small phone', 320]] as const) {
    test(`the finished panel passes axe and fits a ${name} screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('./#challenge');
      expect(await wins(page, FIRST.solution)).toBe(10);
      await page.locator('#student-worked summary').click();
      const results = await new AxeBuilder({ page }).include('#challenge').include(LAB.reading).analyze();
      expect(results.violations).toEqual([]);
      const tooWide = await page.locator(`#challenge, ${LAB.reading}`).evaluateAll((nodes) =>
        nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.id),
      );
      expect(tooWide).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});
