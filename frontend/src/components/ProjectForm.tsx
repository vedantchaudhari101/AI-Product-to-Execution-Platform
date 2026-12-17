import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ProjectStatus } from '@/api/types';

export const projectFormSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(150),
  description: z.string().trim().max(2000, 'Keep it under 2000 characters'),
  targetDeadline: z.string(),
  teamSize: z.string().refine((v) => v === '' || (/^\d+$/.test(v) && +v >= 1 && +v <= 1000), 'Enter a number between 1 and 1000'),
  status: z.enum(['draft', 'planning', 'active', 'completed', 'archived']).optional(),
});
export type ProjectFormValues = z.infer<typeof projectFormSchema>;

export function toProjectPayload(v: ProjectFormValues) {
  return {
    name: v.name,
    description: v.description,
    targetDeadline: v.targetDeadline || null,
    teamSize: v.teamSize ? Number(v.teamSize) : null,
    ...(v.status ? { status: v.status } : {}),
  };
}

export function useProjectForm(defaults: ProjectFormValues) {
  return useForm<ProjectFormValues>({ resolver: zodResolver(projectFormSchema), defaultValues: defaults });
}

const STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'planning', label: 'Planning' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
];

export function ProjectFields({ form, withStatus }: { form: ReturnType<typeof useProjectForm>; withStatus?: boolean }) {
  const { register, formState, watch, setValue } = form;
  return (
    <div className="grid gap-5">
      <Field label="Project name" htmlFor="p-name" error={formState.errors.name?.message}>
        <Input id="p-name" placeholder="e.g. FoodDash delivery app" aria-invalid={!!formState.errors.name} {...register('name')} />
      </Field>
      <Field label="Short description" htmlFor="p-desc" optional error={formState.errors.description?.message}>
        <Textarea id="p-desc" rows={3} placeholder="One or two sentences your team will recognise." {...register('description')} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Target deadline" htmlFor="p-deadline" optional>
          <Input id="p-deadline" type="date" {...register('targetDeadline')} />
        </Field>
        <Field label="Estimated team size" htmlFor="p-team" optional error={formState.errors.teamSize?.message}>
          <Input id="p-team" inputMode="numeric" placeholder="e.g. 6" aria-invalid={!!formState.errors.teamSize} {...register('teamSize')} />
        </Field>
      </div>
      {withStatus && (
        <Field label="Status" htmlFor="p-status">
          <Select value={watch('status')} onValueChange={(v) => setValue('status', v as ProjectStatus, { shouldDirty: true })}>
            <SelectTrigger id="p-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </div>
  );
}
