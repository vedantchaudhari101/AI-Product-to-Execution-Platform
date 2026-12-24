import { applyRefinement } from '../src/modules/ai/prdRefinement';
import { parsePrd } from '../src/modules/ai/prdTask';
import { canonicalId, ID_FORMATS, repairIds } from '../src/modules/ai/prdIds';
import { prdJsonSchema } from '../src/modules/ai/prd.schema';
import { refinementResponse, validPrd } from './fixtures';

const dep = (id: string, name = 'Maps API') => ({ id, name, type: 'api' as const, purpose: 'Delivery maps', source: 'user_brief' as const, sourceRef: 'Refinement request' });

describe('ID formats', () => {
  it('tells the model the format in the schema it receives (Gemini ignores `pattern`)', () => {
    const schema = prdJsonSchema() as any;
    const idField = schema.properties.externalDependencies.items.properties.id;
    expect(idField.pattern).toBeUndefined();
    expect(idField.description).toMatch(/DEP-01/);
    expect(schema.properties.userStories.items.properties.epicId.description).toMatch(/EP-01/);
  });

  it.each([
    ['DEP1', 'DEP-01'],
    ['dep-01', 'DEP-01'],
    ['DEP_7', 'DEP-07'],
    [' DEP-03 ', 'DEP-03'],
    ['DEP 012', 'DEP-12'],
    ['DEP-0004', 'DEP-04'],
    ['D-01', null],
    ['EXT-01', null],
    ['DEP-01a', null],
    [7, null],
  ])('canonicalId(%j) = %j', (raw, expected) => {
    expect(canonicalId(raw, ID_FORMATS.externalDependencies)).toBe(expected);
  });
});

describe('initial generation repairs ID slips instead of failing', () => {
  it('fixes formats, renumbers duplicates and unusable IDs, and follows references', () => {
    const raw = structuredClone(validPrd) as any;
    raw.externalDependencies = [dep('dep1', 'A'), dep('DEP-01', 'B'), dep('Stripe', 'C')];
    raw.epics[1].id = 'EP_2';
    raw.userStories.forEach((s: any) => s.epicId === 'EP-02' && (s.epicId = 'EP_2'));
    const prd = parsePrd(raw);
    expect(prd.externalDependencies.map((d) => [d.id, d.name])).toEqual([
      ['DEP-01', 'A'],
      ['DEP-02', 'B'], // duplicate of the repaired DEP-01 gets the next number
      ['DEP-03', 'C'],
    ]);
    expect(prd.epics.map((e) => e.id)).toEqual(['EP-01', 'EP-02']);
    expect(prd.userStories.every((s) => ['EP-01', 'EP-02'].includes(s.epicId))).toBe(true);
  });

  it('leaves valid IDs exactly as they are', () => {
    expect(parsePrd(structuredClone(validPrd))).toEqual(validPrd);
  });
});

describe('refinement IDs', () => {
  it('accepts a new dependency with a proper ID', () => {
    const r = applyRefinement(validPrd, refinementResponse({ externalDependencies: [dep('DEP-02')] }));
    expect(r.content.externalDependencies.map((d) => d.id)).toEqual(['DEP-01', 'DEP-02']);
    expect(r.warnings).toEqual([]);
  });

  it.each(['DEP1', 'dep-01', 'D-01', 'EXT-01', 'Maps', ''])('gives a new dependency with ID %j a fresh ID instead of failing or overwriting DEP-01', (bad) => {
    const r = applyRefinement(validPrd, refinementResponse({ externalDependencies: [dep(bad)] }));
    expect(r.content.externalDependencies.map((d) => [d.id, d.name])).toEqual([
      ['DEP-01', 'Payment gateway'],
      ['DEP-02', 'Maps API'],
    ]);
    expect(r.warnings.join(' ')).toMatch(/Corrected AI-generated IDs/);
  });

  it('edits an existing dependency in place when the ID matches', () => {
    const r = applyRefinement(validPrd, refinementResponse({ externalDependencies: [{ ...validPrd.externalDependencies[0], name: 'Stripe' }] }));
    expect(r.content.externalDependencies).toEqual([{ ...validPrd.externalDependencies[0], name: 'Stripe' }]);
  });

  it('never gives a new item the ID of an item removed in the same change', () => {
    const r = applyRefinement(
      validPrd,
      refinementResponse({ externalDependencies: [dep('DEP 1', 'Replacement')] }, { removals: [{ id: 'DEP-01', reason: 'Replaced' }] }),
    );
    expect(r.content.externalDependencies.map((d) => [d.id, d.name])).toEqual([['DEP-02', 'Replacement']]);
  });

  it('numbers several new items uniquely', () => {
    const r = applyRefinement(validPrd, refinementResponse({ externalDependencies: [dep('new', 'X'), dep('new', 'Y'), dep('DEP-02', 'Z')] }));
    const ids = r.content.externalDependencies.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['DEP-01', 'DEP-03', 'DEP-04', 'DEP-02'].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)));
  });
});

describe('workflow step IDs', () => {
  it('fixes step IDs and updates links', () => {
    const wf: Record<string, unknown> = {
      workflows: [
        {
          id: 'WF-01',
          steps: [
            { id: 'step-1', next: [{ to: 's2' }] },
            { id: 's2', next: [{ to: 'S3' }] },
            { id: 'S3', next: [] },
          ],
        },
      ],
    };
    repairIds(wf);
    const steps = (wf.workflows as any)[0].steps;
    expect(steps.map((s: any) => s.id)).toEqual(['S1', 'S2', 'S3']);
    expect(steps[0].next[0].to).toBe('S2');
  });
});
