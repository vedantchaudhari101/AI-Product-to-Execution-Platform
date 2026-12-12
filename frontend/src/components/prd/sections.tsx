import { Bot, FileText, HelpCircle, Layers, ShieldAlert, Target, UserRound } from 'lucide-react';
import type { NfrCategory, PrdContent, Statement } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { PriorityBadge } from '@/components/StatusBadge';
import { AddButton, AutoText, OriginSelect, PrioritySelect, RemoveButton, nextId, update } from './editors';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from './Switch';

type SectionProps = { content: PrdContent; editing: boolean; onChange: (c: PrdContent) => void };

export function OriginBadge({ origin }: { origin: Statement['origin'] }) {
  return origin === 'user_provided' ? (
    <Badge variant="info"><UserRound /> From brief</Badge>
  ) : (
    <Badge variant="violet"><Bot /> AI assumption</Badge>
  );
}

function SectionTitle({ icon: Icon, children }: { icon: typeof Target; children: React.ReactNode }) {
  return (
    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
      <Icon className="size-4 text-primary" /> {children}
    </h3>
  );
}

function StringList({ items, editing, onChange, addLabel, itemLabel }: { items: string[]; editing: boolean; onChange: (v: string[]) => void; addLabel: string; itemLabel: string }) {
  if (!editing) {
    return items.length ? (
      <ul className="space-y-1.5 text-sm">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2.5"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/60" />{t}</li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-muted-foreground">None listed.</p>
    );
  }
  return (
    <div className="space-y-2">
      {items.map((t, i) => (
        <div key={i} className="flex items-start gap-2">
          <AutoText label={`${itemLabel} ${i + 1}`} value={t} onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} />
          <RemoveButton label={`Remove ${itemLabel} ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))} />
        </div>
      ))}
      <AddButton onClick={() => onChange([...items, ''])}>{addLabel}</AddButton>
    </div>
  );
}

function StatementList({ items, editing, onChange, addLabel }: { items: Statement[]; editing: boolean; onChange: (v: Statement[]) => void; addLabel: string }) {
  if (!editing) {
    return items.length ? (
      <ul className="space-y-2">
        {items.map((s, i) => (
          <li key={i} className="flex flex-col gap-1.5 rounded-lg border bg-muted/20 px-3 py-2.5 text-sm sm:flex-row sm:items-start sm:justify-between">
            <span>{s.statement}</span>
            <span className="shrink-0"><OriginBadge origin={s.origin} /></span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-muted-foreground">None listed.</p>
    );
  }
  return (
    <div className="space-y-2">
      {items.map((s, i) => (
        <div key={i} className="flex items-start gap-2">
          <AutoText label={`Statement ${i + 1}`} value={s.statement} onChange={(v) => onChange(update(items, i, { statement: v }))} />
          <OriginSelect value={s.origin} onChange={(v) => onChange(update(items, i, { origin: v }))} />
          <RemoveButton label={`Remove statement ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))} />
        </div>
      ))}
      <AddButton onClick={() => onChange([...items, { statement: '', origin: 'ai_inferred' }])}>{addLabel}</AddButton>
    </div>
  );
}

export function OverviewSection({ content, editing, onChange }: SectionProps) {
  const o = content.overview;
  const set = (patch: Partial<typeof o>) => onChange({ ...content, overview: { ...o, ...patch } });
  return (
    <div className="grid gap-6">
      <Card>
        <CardContent className="space-y-5">
          <div>
            <SectionTitle icon={FileText}>Product summary</SectionTitle>
            {editing ? (
              <div className="space-y-2">
                <AutoText label="Product name" value={o.productName} onChange={(v) => set({ productName: v })} className="font-medium" />
                <AutoText label="Summary" value={o.summary} onChange={(v) => set({ summary: v })} />
              </div>
            ) : (
              <p className="text-sm leading-relaxed">{o.summary}</p>
            )}
          </div>
          <div>
            <SectionTitle icon={ShieldAlert}>Problem statement</SectionTitle>
            {editing ? <AutoText label="Problem statement" value={o.problemStatement} onChange={(v) => set({ problemStatement: v })} /> : <p className="text-sm leading-relaxed">{o.problemStatement}</p>}
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardContent>
            <SectionTitle icon={UserRound}>Target audience</SectionTitle>
            <StringList items={o.targetAudience} editing={editing} onChange={(v) => set({ targetAudience: v })} addLabel="Add audience" itemLabel="Audience" />
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <SectionTitle icon={Target}>Product goals</SectionTitle>
            <StringList items={o.goals} editing={editing} onChange={(v) => set({ goals: v })} addLabel="Add goal" itemLabel="Goal" />
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardContent>
          <SectionTitle icon={Bot}>Assumptions</SectionTitle>
          <StatementList items={o.assumptions} editing={editing} onChange={(v) => set({ assumptions: v })} addLabel="Add assumption" />
        </CardContent>
      </Card>
    </div>
  );
}

export function FunctionalSection({ content, editing, onChange }: SectionProps) {
  const list = content.functionalRequirements;
  const set = (v: typeof list) => onChange({ ...content, functionalRequirements: v });
  return (
    <div className="space-y-3">
      {list.map((r, i) => (
        <Card key={i}>
          <CardContent className="space-y-2">
            {editing ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono">{r.id}</Badge>
                  <PrioritySelect value={r.priority} onChange={(v) => set(update(list, i, { priority: v }))} />
                  <div className="ml-auto"><RemoveButton label={`Remove ${r.id}`} onClick={() => set(list.filter((_, j) => j !== i))} /></div>
                </div>
                <AutoText label={`${r.id} title`} value={r.title} onChange={(v) => set(update(list, i, { title: v }))} className="font-medium" />
                <AutoText label={`${r.id} description`} value={r.description} onChange={(v) => set(update(list, i, { description: v }))} />
                <AutoText label={`${r.id} module`} value={r.module} onChange={(v) => set(update(list, i, { module: v }))} placeholder="Module or feature" className="text-xs" />
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono">{r.id}</Badge>
                  <span className="font-medium">{r.title}</span>
                  <span className="ml-auto flex items-center gap-2"><Badge variant="secondary">{r.module}</Badge><PriorityBadge value={r.priority} /></span>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{r.description}</p>
              </>
            )}
          </CardContent>
        </Card>
      ))}
      {editing && (
        <AddButton onClick={() => set([...list, { id: nextId(list.map((r) => r.id), 'FR', 3), title: '', description: '', priority: 'should', module: '' }])}>
          Add functional requirement
        </AddButton>
      )}
    </div>
  );
}

const NFR_CATEGORIES: NfrCategory[] = ['performance', 'scalability', 'security', 'availability', 'reliability', 'maintainability', 'usability', 'compliance', 'other'];

export function NonFunctionalSection({ content, editing, onChange }: SectionProps) {
  const list = content.nonFunctionalRequirements;
  const set = (v: typeof list) => onChange({ ...content, nonFunctionalRequirements: v });
  return (
    <div className="space-y-3">
      {list.map((r, i) => (
        <Card key={i}>
          <CardContent className="space-y-2">
            {editing ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono">{r.id}</Badge>
                  <Select value={r.category} onValueChange={(v) => set(update(list, i, { category: v as NfrCategory }))}>
                    <SelectTrigger className="h-8 w-40 text-xs capitalize" aria-label="Category"><SelectValue /></SelectTrigger>
                    <SelectContent>{NFR_CATEGORIES.map((c) => <SelectItem key={c} value={c} className="capitalize">{c}</SelectItem>)}</SelectContent>
                  </Select>
                  <PrioritySelect value={r.priority} onChange={(v) => set(update(list, i, { priority: v }))} />
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={r.isAssumption} onChange={(v) => set(update(list, i, { isAssumption: v }))} label="Needs confirmation" /> Needs confirmation
                  </label>
                  <div className="ml-auto"><RemoveButton label={`Remove ${r.id}`} onClick={() => set(list.filter((_, j) => j !== i))} /></div>
                </div>
                <AutoText label={`${r.id} title`} value={r.title} onChange={(v) => set(update(list, i, { title: v }))} className="font-medium" />
                <AutoText label={`${r.id} description`} value={r.description} onChange={(v) => set(update(list, i, { description: v }))} />
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono">{r.id}</Badge>
                  <span className="font-medium">{r.title}</span>
                  <span className="ml-auto flex items-center gap-2">
                    <Badge variant="secondary" className="capitalize">{r.category}</Badge>
                    {r.isAssumption && <Badge variant="violet"><Bot /> Needs confirmation</Badge>}
                    <PriorityBadge value={r.priority} />
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{r.description}</p>
              </>
            )}
          </CardContent>
        </Card>
      ))}
      {editing && (
        <AddButton onClick={() => set([...list, { id: nextId(list.map((r) => r.id), 'NFR', 3), category: 'other', title: '', description: '', priority: 'should', isAssumption: false }])}>
          Add non-functional requirement
        </AddButton>
      )}
    </div>
  );
}

export function EpicsSection({ content, editing, onChange }: SectionProps) {
  const list = content.epics;
  const set = (v: typeof list) => onChange({ ...content, epics: v });
  const storyCount = (id: string) => content.userStories.filter((s) => s.epicId === id).length;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {list.map((e, i) => (
        <Card key={i}>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono">{e.id}</Badge>
              {editing ? (
                <div className="ml-auto">
                  <RemoveButton
                    label={`Remove ${e.id}`}
                    onClick={() => set(list.filter((_, j) => j !== i))}
                  />
                </div>
              ) : (
                <span className="ml-auto text-xs text-muted-foreground">{storyCount(e.id)} stories</span>
              )}
            </div>
            {editing ? (
              <>
                <AutoText label={`${e.id} title`} value={e.title} onChange={(v) => set(update(list, i, { title: v }))} className="font-medium" />
                <AutoText label={`${e.id} description`} value={e.description} onChange={(v) => set(update(list, i, { description: v }))} />
                <div className="text-xs font-medium text-muted-foreground">Business value</div>
                <AutoText label={`${e.id} business value`} value={e.businessValue} onChange={(v) => set(update(list, i, { businessValue: v }))} />
                {storyCount(e.id) > 0 && <p className="text-xs text-amber-700">{storyCount(e.id)} stories reference this epic. Reassign them before removing it.</p>}
              </>
            ) : (
              <>
                <div className="font-medium">{e.title}</div>
                <p className="text-sm text-muted-foreground">{e.description}</p>
                <div className="rounded-md bg-emerald-50/70 px-3 py-2 text-[13px] text-emerald-900"><span className="font-medium">Business value: </span>{e.businessValue}</div>
              </>
            )}
          </CardContent>
        </Card>
      ))}
      {editing && (
        <div>
          <AddButton onClick={() => set([...list, { id: nextId(list.map((e) => e.id), 'EP', 2), title: '', description: '', businessValue: '' }])}>Add epic</AddButton>
        </div>
      )}
    </div>
  );
}

export function StoriesSection({ content, editing, onChange }: SectionProps) {
  const list = content.userStories;
  const set = (v: typeof list) => onChange({ ...content, userStories: v });
  const epicTitle = (id: string) => content.epics.find((e) => e.id === id)?.title ?? 'Unknown epic';
  const groups = editing ? [{ id: '__all', stories: list.map((s, i) => ({ s, i })) }] : content.epics.map((e) => ({ id: e.id, stories: list.map((s, i) => ({ s, i })).filter(({ s }) => s.epicId === e.id) }));

  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.id}>
          {!editing && (
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Layers className="size-4 text-primary" /> {g.id} · {epicTitle(g.id)}
              <span className="font-normal text-muted-foreground">({g.stories.length})</span>
            </h3>
          )}
          <div className="space-y-3">
            {g.stories.map(({ s, i }) => (
              <Card key={i}>
                <CardContent className="space-y-3">
                  {editing ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono">{s.id}</Badge>
                        <PrioritySelect value={s.priority} onChange={(v) => set(update(list, i, { priority: v }))} />
                        <Select value={s.epicId} onValueChange={(v) => set(update(list, i, { epicId: v }))}>
                          <SelectTrigger className="h-8 w-56 text-xs" aria-label="Epic"><SelectValue /></SelectTrigger>
                          <SelectContent>{content.epics.map((e) => <SelectItem key={e.id} value={e.id}>{e.id} · {e.title || 'Untitled'}</SelectItem>)}</SelectContent>
                        </Select>
                        <div className="ml-auto"><RemoveButton label={`Remove ${s.id}`} onClick={() => set(list.filter((_, j) => j !== i))} /></div>
                      </div>
                      <AutoText label={`${s.id} title`} value={s.title} onChange={(v) => set(update(list, i, { title: v }))} className="font-medium" />
                      <AutoText label={`${s.id} description`} value={s.description} onChange={(v) => set(update(list, i, { description: v }))} placeholder="As a <user>, I want <functionality>, so that <benefit>." />
                      <div className="text-xs font-medium text-muted-foreground">Acceptance criteria</div>
                      <StringList items={s.acceptanceCriteria} editing onChange={(v) => set(update(list, i, { acceptanceCriteria: v }))} addLabel="Add criterion" itemLabel={`${s.id} criterion`} />
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono">{s.id}</Badge>
                        <span className="font-medium">{s.title}</span>
                        <span className="ml-auto"><PriorityBadge value={s.priority} /></span>
                      </div>
                      <p className="border-l-2 border-primary/40 pl-3 text-sm italic text-muted-foreground">{s.description}</p>
                      <div>
                        <div className="mb-1.5 text-xs font-medium text-muted-foreground uppercase">Acceptance criteria</div>
                        <ul className="space-y-1 text-sm">
                          {s.acceptanceCriteria.map((c, j) => (
                            <li key={j} className="flex gap-2"><span className="mt-[3px] flex size-4 shrink-0 items-center justify-center rounded border text-[10px] text-muted-foreground">{j + 1}</span>{c}</li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            ))}
            {!editing && g.stories.length === 0 && <p className="text-sm text-muted-foreground">No stories in this epic.</p>}
          </div>
        </section>
      ))}
      {editing && (
        <AddButton
          onClick={() =>
            set([...list, { id: nextId(list.map((s) => s.id), 'US', 3), title: '', description: '', priority: 'should', epicId: content.epics[0]?.id ?? 'EP-01', acceptanceCriteria: [''] }])
          }
        >
          Add user story
        </AddButton>
      )}
    </div>
  );
}

export function ConstraintsSection({ content, editing, onChange }: SectionProps) {
  const c = content.constraintsAndAssumptions;
  const set = (patch: Partial<typeof c>) => onChange({ ...content, constraintsAndAssumptions: { ...c, ...patch } });
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card><CardContent><SectionTitle icon={Bot}>Technical assumptions</SectionTitle><StatementList items={c.technicalAssumptions} editing={editing} onChange={(v) => set({ technicalAssumptions: v })} addLabel="Add assumption" /></CardContent></Card>
      <Card><CardContent><SectionTitle icon={Target}>Product assumptions</SectionTitle><StatementList items={c.productAssumptions} editing={editing} onChange={(v) => set({ productAssumptions: v })} addLabel="Add assumption" /></CardContent></Card>
      <Card><CardContent><SectionTitle icon={ShieldAlert}>Potential limitations</SectionTitle><StringList items={c.limitations} editing={editing} onChange={(v) => set({ limitations: v })} addLabel="Add limitation" itemLabel="Limitation" /></CardContent></Card>
      <Card className="border-amber-200 bg-amber-50/40"><CardContent><SectionTitle icon={HelpCircle}>Open questions</SectionTitle><StringList items={c.openQuestions} editing={editing} onChange={(v) => set({ openQuestions: v })} addLabel="Add question" itemLabel="Question" /></CardContent></Card>
    </div>
  );
}
