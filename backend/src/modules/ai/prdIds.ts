/**
 * PRD item IDs: one table of formats shared by the schema, the prompts and the repair step.
 *
 * Gemini's structured output does not support JSON Schema `pattern`, so the ID format cannot be
 * enforced by the model's decoder; it is described to the model (schema descriptions + prompts)
 * and then checked by Zod. `repairIds` sits between the two: it fixes the formatting slips models
 * make (DEP1, dep-01, DEP_01, "DEP-01 ") and gives a fresh, unique ID to any item whose ID is
 * unusable or already taken, updating references to it. Valid IDs are never changed, so existing
 * items keep theirs.
 */

export interface IdFormat {
  prefix: string;
  /** Zero-padded digit count used for new IDs, e.g. 3 for FR-001. */
  digits: number;
}

/** Section path -> ID format. Order matches the PRD. */
export const ID_FORMATS = {
  goals: { prefix: 'G', digits: 2 },
  personas: { prefix: 'PER', digits: 2 },
  userJourneys: { prefix: 'UJ', digits: 2 },
  workflows: { prefix: 'WF', digits: 2 },
  functionalRequirements: { prefix: 'FR', digits: 3 },
  nonFunctionalRequirements: { prefix: 'NFR', digits: 3 },
  epics: { prefix: 'EP', digits: 2 },
  userStories: { prefix: 'US', digits: 3 },
  businessRules: { prefix: 'BR', digits: 2 },
  technicalConstraints: { prefix: 'TC', digits: 2 },
  externalDependencies: { prefix: 'DEP', digits: 2 },
  assumptions: { prefix: 'A', digits: 2 },
  clarificationQuestions: { prefix: 'Q', digits: 2 },
  risks: { prefix: 'R', digits: 2 },
  'mvpRecommendations.recommendations': { prefix: 'MVP', digits: 2 },
} as const satisfies Record<string, IdFormat>;
export type IdSection = keyof typeof ID_FORMATS;

export const exampleId = (f: IdFormat, n = 1) => `${f.prefix}-${String(n).padStart(f.digits, '0')}`;
export const idRegex = (prefix: string) => new RegExp(`^${prefix}-\\d{1,4}$`);
export const WORKFLOW_STEP_ID = /^S\d{1,3}$/;

/** One line per list, for prompts: "Goals G-01, G-02, ...; ...". */
export function idFormatGuide(): string {
  return Object.entries(ID_FORMATS)
    .map(([section, f]) => `${section}: ${exampleId(f, 1)}, ${exampleId(f, 2)}, ...`)
    .join('; ');
}

type Item = Record<string, unknown>;

function getList(prd: Item, path: string): Item[] | undefined {
  const [a, b] = path.split('.');
  const v = b ? (prd[a] as Item | undefined)?.[b] : prd[a];
  return Array.isArray(v) ? (v as Item[]) : undefined;
}

const num = (id: string, prefix: string) => {
  const m = id.match(new RegExp(`^${prefix}-(\\d{1,4})$`));
  return m ? Number(m[1]) : null;
};

/** "dep-1", "DEP01", "DEP_01", " DEP-01 " -> "DEP-01"/"DEP-1" style canonical form, or null. */
export function canonicalId(raw: unknown, f: IdFormat): string | null {
  if (typeof raw !== 'string') return null;
  const m = raw.trim().toUpperCase().match(new RegExp(`^${f.prefix}[\\s_\\-\\.]*0*(\\d{1,4})$`));
  return m ? `${f.prefix}-${m[1].padStart(f.digits, '0')}` : null;
}

export interface IdRepair {
  section: string;
  from: string;
  to: string;
}

/**
 * Repairs IDs in `prd` in place and returns what changed.
 * `reserved` holds IDs that must not be given to a new item (e.g. the current PRD's IDs, which a
 * refinement must not reuse for something else). An item that already has a valid reserved ID is
 * an edit of that item and keeps it.
 */
export function repairIds(prd: Item, reserved: Iterable<string> = []): IdRepair[] {
  const repairs: IdRepair[] = [];
  const taken = new Set(reserved);
  const renames = new Map<string, string>();

  for (const [section, f] of Object.entries(ID_FORMATS) as [IdSection, IdFormat][]) {
    const list = getList(prd, section);
    if (!list) continue;
    const re = idRegex(f.prefix);
    let max = 0;
    for (const id of [...taken, ...list.map((i) => i?.id)]) {
      const n = typeof id === 'string' ? num(id, f.prefix) : null;
      if (n !== null) max = Math.max(max, n);
    }
    const seen = new Set<string>();
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const original = item.id;
      const valid = typeof original === 'string' && re.test(original);
      let id = valid ? (original as string) : canonicalId(original, f);
      // A malformed ID is a new item's: never let its tidied form land on a reserved (existing) ID,
      // which would overwrite that item.
      if (!valid && id && taken.has(id)) id = null;
      if (!id || seen.has(id)) {
        max += 1;
        id = exampleId(f, max);
      }
      seen.add(id);
      if (id !== original) {
        item.id = id;
        repairs.push({ section, from: String(original ?? ''), to: id });
        // Only an unambiguous rename can be followed by references.
        if (typeof original === 'string' && original && !renames.has(original)) renames.set(original, id);
      }
    }
  }

  if (renames.size) remapReferences(prd, renames);
  repairWorkflowSteps(prd, repairs);
  return repairs;
}

const mapId = (renames: Map<string, string>) => (v: unknown) => (typeof v === 'string' && renames.has(v) ? renames.get(v)! : v);

function remapReferences(prd: Item, renames: Map<string, string>) {
  const m = mapId(renames);
  const mapArray = (item: Item, key: string) => {
    if (Array.isArray(item[key])) item[key] = (item[key] as unknown[]).map(m);
  };
  for (const s of getList(prd, 'userStories') ?? []) if (s) s.epicId = m(s.epicId);
  for (const r of getList(prd, 'functionalRequirements') ?? []) if (r) mapArray(r, 'relatedStoryIds');
  for (const j of getList(prd, 'userJourneys') ?? []) {
    if (!j) continue;
    j.personaId = m(j.personaId);
    mapArray(j, 'relatedRequirementIds');
  }
  for (const w of getList(prd, 'workflows') ?? []) if (w) mapArray(w, 'relatedJourneyIds');
  for (const r of getList(prd, 'mvpRecommendations.recommendations') ?? []) if (r) mapArray(r, 'relatedIds');
}

/** Workflow step IDs (S1, S2, ...) are local to each workflow; links are updated with them. */
function repairWorkflowSteps(prd: Item, repairs: IdRepair[]) {
  for (const wf of getList(prd, 'workflows') ?? []) {
    if (!wf || !Array.isArray(wf.steps)) continue;
    const steps = wf.steps as Item[];
    let max = 0;
    for (const st of steps) {
      const m = typeof st?.id === 'string' ? st.id.match(/^S(\d{1,3})$/) : null;
      if (m) max = Math.max(max, Number(m[1]));
    }
    const renames = new Map<string, string>();
    const seen = new Set<string>();
    for (const st of steps) {
      if (!st || typeof st !== 'object') continue;
      const original = st.id;
      const canon = typeof original === 'string' ? original.trim().toUpperCase().match(/^(?:S|STEP)[\s_\-.]*0*(\d{1,3})$/) : null;
      let id = typeof original === 'string' && WORKFLOW_STEP_ID.test(original) ? original : canon ? `S${canon[1]}` : null;
      if (!id || seen.has(id)) id = `S${++max}`;
      seen.add(id);
      if (id !== original) {
        st.id = id;
        repairs.push({ section: `workflows.${String(wf.id)}.steps`, from: String(original ?? ''), to: id });
        if (typeof original === 'string' && original && !renames.has(original)) renames.set(original, id);
      }
    }
    if (renames.size) {
      const m = mapId(renames);
      for (const st of steps) {
        if (st && Array.isArray(st.next)) for (const n of st.next as Item[]) if (n) n.to = m(n.to);
      }
    }
  }
}
