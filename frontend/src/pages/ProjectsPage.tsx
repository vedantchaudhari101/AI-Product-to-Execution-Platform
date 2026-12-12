import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { useCan } from '@/api/hooks';
import { PageHeader } from '@/components/PageHeader';
import { ProjectList } from '@/components/ProjectList';
import { Button } from '@/components/ui/button';

export function ProjectsPage() {
  const can = useCan();
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Projects"
        description="Every product plan in this organization."
        actions={can('project:create') && <Button asChild><Link to="/projects/new"><Plus /> New project</Link></Button>}
      />
      <ProjectList />
    </div>
  );
}
