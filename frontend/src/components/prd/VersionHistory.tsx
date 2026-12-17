import { useState } from 'react';
import { Bot, Eye, Pencil } from 'lucide-react';
import { usePrdVersion, usePrdVersions } from '@/api/hooks';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { PrdDocument } from './PrdDocument';

export function VersionHistory({ projectId, currentVersion, approvedVersion }: { projectId: string; currentVersion: number; approvedVersion: number | null }) {
  const { data, isLoading } = usePrdVersions(projectId);
  const [viewing, setViewing] = useState<number | null>(null);
  const version = usePrdVersion(projectId, viewing);

  if (isLoading) return <Skeleton className="h-40" />;
  return (
    <>
      <Card className="divide-y">
        {data?.map((v) => (
          <div key={v.version} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className={`flex size-8 items-center justify-center rounded-full ${v.source === 'generated' ? 'bg-violet-50 text-violet-600' : 'bg-sky-50 text-sky-600'}`}>
                {v.source === 'generated' ? <Bot className="size-4" /> : <Pencil className="size-4" />}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  Version {v.version}
                  <Badge variant={v.source === 'generated' ? 'violet' : 'info'}>{v.source === 'generated' ? 'AI generated' : 'Edited'}</Badge>
                  {v.version === currentVersion && <Badge variant="secondary">Current</Badge>}
                  {v.version === approvedVersion && <Badge variant="success">Approved</Badge>}
                </div>
                <div className="text-[13px] text-muted-foreground">
                  {v.changeSummary} · {v.createdBy?.name ?? 'Unknown'} · {formatDate(v.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
                  {v.aiModel && ` · ${v.aiModel}`}
                </div>
              </div>
            </div>
            <Button variant="ghost" size="sm" className="sm:ml-auto" onClick={() => setViewing(v.version)}>
              <Eye /> View
            </Button>
          </div>
        ))}
      </Card>
      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Version {viewing}</DialogTitle>
            <DialogDescription>{version.data ? `${version.data.source === 'generated' ? 'AI generated' : 'Edited'} · ${version.data.changeSummary}` : 'Loading…'}</DialogDescription>
          </DialogHeader>
          {version.data ? <PrdDocument content={version.data.content} /> : <Skeleton className="h-64" />}
        </DialogContent>
      </Dialog>
    </>
  );
}
