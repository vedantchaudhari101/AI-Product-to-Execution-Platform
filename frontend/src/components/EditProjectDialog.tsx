import { useEffect } from 'react';
import { toast } from 'sonner';
import { useUpdateProject } from '@/api/hooks';
import type { Project } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { toDateInput } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ProjectFields, toProjectPayload, useProjectForm } from './ProjectForm';

export function EditProjectDialog({ project, open, onOpenChange }: { project: Project; open: boolean; onOpenChange: (o: boolean) => void }) {
  const update = useUpdateProject(project.id);
  const defaults = {
    name: project.name,
    description: project.description,
    targetDeadline: toDateInput(project.targetDeadline),
    teamSize: project.teamSize ? String(project.teamSize) : '',
    status: project.status,
  };
  const form = useProjectForm(defaults);
  useEffect(() => {
    if (open) form.reset(defaults);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project.id]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit project</DialogTitle>
          <DialogDescription>Update the project details. The product brief is edited separately.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-6"
          onSubmit={form.handleSubmit((v) =>
            update.mutate(toProjectPayload(v), {
              onSuccess: () => (toast.success('Project updated'), onOpenChange(false)),
              onError: (e) => toast.error(errorMessage(e)),
            }),
          )}
          noValidate
        >
          <ProjectFields form={form} withStatus />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={update.isPending}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
