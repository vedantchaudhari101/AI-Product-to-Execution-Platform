import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { ArrowLeft, Rocket } from 'lucide-react';
import { useCreateProject } from '@/api/hooks';
import { errorMessage } from '@/lib/api';
import { PageHeader } from '@/components/PageHeader';
import { ProjectFields, toProjectPayload, useProjectForm } from '@/components/ProjectForm';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';

export function CreateProjectPage() {
  const create = useCreateProject();
  const navigate = useNavigate();
  const form = useProjectForm({ name: '', description: '', targetDeadline: '', teamSize: '' });

  return (
    <div className="mx-auto max-w-2xl animate-fade-in">
      <PageHeader
        eyebrow={<Link to="/" className="inline-flex items-center gap-1 hover:text-primary-strong"><ArrowLeft className="size-3.5" /> Dashboard</Link>}
        icon={Rocket}
        title="New project"
        description="Start with the basics. Next you'll describe the product in a brief, and AI drafts the PRD from it."
      />
      <form
        onSubmit={form.handleSubmit((v) =>
          create.mutate(toProjectPayload(v), {
            onSuccess: (p) => {
              toast.success('Project created');
              navigate(`/projects/${p.id}/brief`);
            },
            onError: (e) => toast.error(errorMessage(e)),
          }),
        )}
        noValidate
      >
        <Card>
          <CardContent className="pt-6">
            <ProjectFields form={form} />
          </CardContent>
          <CardFooter className="justify-end gap-2.5 rounded-b-2xl bg-canvas py-4">
            <Button type="button" variant="outline" onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create and write brief</Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}
