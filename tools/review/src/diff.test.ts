import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DIFF_MARKER } from './diff.ts';
import { fixtureRepo, type Repo } from './repo.test-data.ts';

const repos: Repo[] = [];
const repo = () => {
  const created = fixtureRepo();
  repos.push(created);
  return created;
};
afterEach(() => {
  for (const created of repos.splice(0)) created.cleanup();
});

/** The report without its header line of commit ids. */
const body = (markdown: string) =>
  markdown
    .split('\n')
    .filter((line) => !line.startsWith('Base `'))
    .join('\n');

describe('diff --base', () => {
  it('reports that nothing changed', () => {
    const r = repo();
    r.write('products/README.md', 'x\n').commit('docs');
    const { code, out } = r.run('diff', '--base', 'main');
    expect(code).toBe(0);
    expect(out.split('\n')[0]).toBe(DIFF_MARKER);
    expect(out).toContain('Method version 0.0.0-fixture.');
    expect(out).toContain(
      'No criterion score, overall score, frontier, default weight or default ranking changes.',
    );
  });

  it('reports criterion, overall, frontier and ranking moves (snapshot)', () => {
    const r = repo();
    // Hardware B's security rises above the frontier; Mobile C loses its cost frontier; Hardware E
    // gets its missing recovery score; Hardware A's control becomes not rated.
    r.score('hardware-b', 'security', 97)
      .score('mobile-c', 'cost', 70)
      .score('hardware-e', 'recovery', 95)
      .score('hardware-a', 'control', null)
      .commit('changes');
    const { code, out } = r.run('diff', '--base', 'main');
    expect(code).toBe(0);
    expect(body(out)).toMatchInlineSnapshot(`
      "<!-- wtc-rating-diff -->
      ## Rating diff


      ### \`hardware-wallets\`

      **Criterion scores**

      | Product | Criterion | Base | Head | Change |
      | --- | --- | ---: | ---: | ---: |
      | \`hardware-wallets/hardware-a\` | control | 96 | not rated |  |
      | \`hardware-wallets/hardware-b\` | security | 88 | 97 | +9 |
      | \`hardware-wallets/hardware-e\` | recovery | not rated | 95 |  |
      | \`hardware-wallets/mobile-c\` | cost | 88 | 70 | -18 |

      **Overall under the default weights**

      | Product | Base | Head | Change |
      | --- | ---: | ---: | ---: |
      | \`hardware-wallets/hardware-a\` | 82 | 79 | -3 |
      | \`hardware-wallets/hardware-b\` | 85 | 87 | +2 |
      | \`hardware-wallets/mobile-c\` | 79 | 78 | -1 |

      **Frontier**

      | Criterion | Base | Head | Change |
      | --- | ---: | ---: | ---: |
      | security | 94 | 97 | +3 |
      | control | 96 | 92 | -4 |
      | cost | 88 | 85 | -3 |
      | recovery | 92 | 95 | +3 |

      **Default ranking**

      | Rank | Product | Overall | Move |
      | ---: | --- | ---: | --- |
      | 1 | \`hardware-wallets/hardware-b\` | 87 |  |
      | 2 | \`hardware-wallets/hardware-e\` | 82 | up 1 |
      | 3 | \`hardware-wallets/hardware-a\` (gaps: control) | 79 | down 1 |
      | 4 | \`hardware-wallets/mobile-c\` | 78 |  |
      | 5 | \`hardware-wallets/mobile-d\` | 64 |  |"
    `);
  });

  it('is deterministic and writes the report to a file with --out', () => {
    const r = repo();
    r.score('hardware-b', 'security', 97).commit('change');
    const first = r.run('diff', '--base', 'main');
    const out = join(r.top, 'report.md');
    expect(r.run('diff', '--base', 'main', '--out', out)).toEqual({ code: 0, out: '', err: '' });
    expect(readFileSync(out, 'utf8')).toBe(`${first.out}\n`);
  });

  it('shows a method change: new weights, new version, retirement', () => {
    const r = repo();
    const file = 'method/versions/0.1.0.yaml';
    r.write(
      file,
      r
        .read('method/versions/0.0.0-fixture.yaml')
        .replace('version: 0.0.0-fixture', 'version: 0.1.0'),
    )
      .set(file, ['catalogues', 'hardware-wallets', 'default_weights', 'security'], 25)
      .set(file, ['catalogues', 'hardware-wallets', 'default_weights', 'compatibility'], 10)
      .set('products/hardware-wallets/hardware-b/product.yaml', ['retired'], true);
    for (const product of [
      'hardware-a',
      'hardware-b',
      'hardware-e',
      'hardware-f',
      'mobile-c',
      'mobile-d',
    ]) {
      r.set(`products/hardware-wallets/${product}/assessment.yaml`, ['method_version'], '0.1.0');
    }
    r.commit('method 0.1.0');
    const { out } = r.run('diff', '--base', 'main');
    expect(out).toContain('Method version 0.0.0-fixture → 0.1.0.');
    expect(out).toContain('**Default weights**');
    expect(out).toContain('| security | 20 | 25 | +5 |');
    expect(out).toContain('| compatibility | 15 | 10 | -5 |');
    expect(out).toContain('`hardware-wallets/hardware-b` (retired)');
    expect(out).toContain('Left the ranking: `hardware-wallets/hardware-b`.');
  });

  it('shows a new category, a removed product and a product that enters the ranking', () => {
    const r = repo();
    r.set('method/versions/0.0.0-fixture.yaml', ['catalogues', 'mobile-wallets'], {
      criteria: [{ id: 'security', name: 'Security', description: 'Keys.' }],
      default_weights: { security: 100 },
    })
      .remove('products/hardware-wallets/mobile-d/assessment.yaml')
      .set('products/hardware-wallets/hardware-f/product.yaml', ['retired'], false)
      .commit('edits');
    const { out } = r.run('diff', '--base', 'main');
    expect(out).toContain('### `mobile-wallets` (new category)');
    expect(out).toContain('| `hardware-wallets/mobile-d` | cost | 85 | – |  |');
    expect(out).toContain('| `hardware-wallets/hardware-f` (no longer retired) | 99 | 99 |  |');
    expect(out).toContain('| 1 | `hardware-wallets/hardware-f` | 99 | new |');
    expect(out).toContain('Left the ranking: `hardware-wallets/mobile-d`.');
  });

  it('fails with exit 2 on content it cannot score', () => {
    const r = repo();
    r.set(
      'products/hardware-wallets/hardware-a/assessment.yaml',
      ['method_version'],
      '9.9.9',
    ).commit('bad');
    const result = r.run('diff', '--base', 'main');
    expect(result.code).toBe(2);
    expect(result.err).toContain('method version 9.9.9 is not in method/versions');
  });
});
