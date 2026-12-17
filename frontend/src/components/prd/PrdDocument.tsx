import type { PrdContent } from '@/api/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ConstraintsSection, EpicsSection, FunctionalSection, NonFunctionalSection, OverviewSection, StoriesSection } from './sections';

/** Tabbed PRD renderer, used for the live PRD (view + edit) and read-only version previews. */
export function PrdDocument({
  content,
  editing = false,
  onChange = () => undefined,
  extraTabs,
}: {
  content: PrdContent;
  editing?: boolean;
  onChange?: (c: PrdContent) => void;
  extraTabs?: { value: string; label: string; content: React.ReactNode }[];
}) {
  const props = { content, editing, onChange };
  const count = (n: number) => <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular-nums">{n}</span>;
  return (
    <Tabs defaultValue="overview">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="functional">Functional {count(content.functionalRequirements.length)}</TabsTrigger>
        <TabsTrigger value="nonfunctional">Non-functional {count(content.nonFunctionalRequirements.length)}</TabsTrigger>
        <TabsTrigger value="epics">Epics {count(content.epics.length)}</TabsTrigger>
        <TabsTrigger value="stories">User stories {count(content.userStories.length)}</TabsTrigger>
        <TabsTrigger value="constraints">Assumptions & questions</TabsTrigger>
        {extraTabs?.map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
      </TabsList>
      <TabsContent value="overview"><OverviewSection {...props} /></TabsContent>
      <TabsContent value="functional"><FunctionalSection {...props} /></TabsContent>
      <TabsContent value="nonfunctional"><NonFunctionalSection {...props} /></TabsContent>
      <TabsContent value="epics"><EpicsSection {...props} /></TabsContent>
      <TabsContent value="stories"><StoriesSection {...props} /></TabsContent>
      <TabsContent value="constraints"><ConstraintsSection {...props} /></TabsContent>
      {extraTabs?.map((t) => <TabsContent key={t.value} value={t.value}>{t.content}</TabsContent>)}
    </Tabs>
  );
}
