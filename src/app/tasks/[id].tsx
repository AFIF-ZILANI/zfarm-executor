/** @jsxImportSource nativewind */
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';

import { InfoRow } from '@/components/profile-parts';
import { EmptyState } from '@/components/ui/empty-state';
import { Glass } from '@/components/ui/glass';
import { HeroButton, HeroFigure, ListCard, Page, SectionHead } from '@/components/ui/page';
import { TextField } from '@/components/ui/text-field';
import { SubmitBar } from '@/components/ui/submit-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useGetData } from '@/lib/api';
import { useSession } from '@/lib/session';
import { can } from '@/lib/permissions';
import { humanise } from '@/lib/profile-format';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { routeForTaskType } from '@/lib/task-forms';
import { dueLabel } from '@/lib/tasks-view';
import { formatTime } from '@/lib/format';
import type { TaskAssignment } from '@/lib/types';
import { goBack } from '@/lib/nav';

/**
 * docs/layout/06-task-detail.md. This is where the unknown-TaskType fallback
 * surfaces: a code no screen handles renders the mark-done branch with the
 * type shown as a plain label, so the worker still knows what was asked and
 * nothing errors. Never a disabled "Open form" — that's the worst of both
 * branches.
 */
export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { employee } = useSession();
  const submit = useQueuedSubmit();

  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Read once at mount. Calling new Date() during render is impure (the
  // React Compiler rejects it), and the overdue line doesn't need to tick.
  const [now] = useState(() => new Date());

  const { data: task, isLoading, isError } = useGetData<TaskAssignment>(
    `/task-assignments/${id}`,
    ['task-assignments', id],
  );

  if (isLoading) {
    return (
      <Page hero={<TaskHead title="Task" />}>
        <View className="mt-6">
          <ListCard>
            <View className="gap-6 p-4">
              <Skeleton width="70%" height={24} />
              <Skeleton height={24} />
              <Skeleton height={24} />
            </View>
          </ListCard>
        </View>
      </Page>
    );
  }

  if (isError || !task) {
    // A 404 here is normal — managers cancel tasks.
    return (
      <Page hero={<TaskHead title="Task" />}>
        <EmptyState
          icon="alert-circle"
          tint="tintRed"
          title="This task is gone."
          body="It may have been cancelled."
          action={{ label: 'Back to dashboard', onPress: () => router.replace('/') }}
        />
      </Page>
    );
  }

  const formRoute = routeForTaskType(task.task.task_type?.code);
  const isOpen = task.status === 'PENDING';
  const overdue = isOpen && new Date(task.due_at).getTime() < now.getTime();
  const isManager = can(employee?.role, 'assign_task');

  const openForm = () => {
    if (!formRoute) return;
    const sep = formRoute.includes('?') ? '&' : '?';
    const params = [task.house_id ? `house_id=${task.house_id}` : '', `task_id=${task.id}`]
      .filter(Boolean)
      .join('&');
    router.push(`${formRoute}${sep}${params}` as Href);
  };

  const markDone = async () => {
    setSubmitting(true);
    try {
      const queued = await submit({
        endpoint: `/task-assignments/${task.id}/complete`,
        body: note.trim() ? { completion_note: note.trim() } : {},
      });
      if (queued) goBack();
    } finally {
      setSubmitting(false);
    }
  };

  const confirmCancel = () => {
    Alert.alert('Cancel this task?', `"${task.title}" will be closed without being done.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel task',
        style: 'destructive',
        onPress: async () => {
          setSubmitting(true);
          try {
            const queued = await submit({ endpoint: `/task-assignments/${task.id}/cancel`, body: {} });
            if (queued) goBack();
          } finally {
            setSubmitting(false);
          }
        },
      },
    ]);
  };

  const done = task.status === 'DONE';
  // The header answers "when": the due time, or for a finished task the time it was finished.
  const finishedAt = done ? task.completed_at : null;
  const details: [label: string, value: string][] = [
    ['Where', task.location_note ?? task.house?.name ?? 'Not set'],
    ...(finishedAt ? [['Was due', dayAndTime(task.due_at, now)] as [string, string]] : []),
    // No "Assigned by" row: TaskAssignment carries assigned_by_id but no relation, and a whole extra
    // employee fetch for one name isn't worth it. Add it when the endpoint includes the relation.
    ...(task.employee?.profile?.name ? [['For', task.employee.profile.name] as [string, string]] : []),
    // Omitted when the task has no type. An unrecognised code shows here as a plain label.
    ...(task.task.task_type?.code ? [['Type', humanise(task.task.task_type.code)] as [string, string]] : []),
  ];

  const hero = (
    <>
      <TaskHead eyebrow="Task" title={task.title} />
      <Glass tone="hero" style={{ marginTop: Spacing.xl }}>
        <View className="flex-row items-center gap-4 pr-4">
          <HeroFigure
            value={dayAndTime(finishedAt ?? task.due_at, now)}
            label={done ? (finishedAt ? 'Done' : 'Done, was due') : !isOpen ? 'Cancelled, was due' : overdue ? 'Overdue' : 'Due'}
          />
          <Feather
            name={done ? 'check-circle' : !isOpen ? 'x-circle' : overdue ? 'alert-circle' : 'clock'}
            size={24}
            color={theme.onHero}
          />
        </View>
      </Glass>
    </>
  );

  return (
    <View className="flex-1 bg-background">
      <Page hero={hero}>
        {task.description ? (
          <>
            <SectionHead title="What to do" />
            <ListCard>
              <Text className="p-4 font-body text-body text-ink">{task.description}</Text>
            </ListCard>
          </>
        ) : null}

        <SectionHead title="Details" />
        <ListCard>
          {details.map(([label, value], i) => (
            <InfoRow key={label} label={label} value={value} last={i === details.length - 1} />
          ))}
        </ListCard>

        {isOpen && !formRoute ? (
          <>
            <SectionHead title="Completion note" />
            <TextField
              label="Completion note"
              hideLabel
              value={note}
              onChangeText={setNote}
              placeholder="Optional"
              multiline
              style={{ backgroundColor: theme.surface }}
            />
          </>
        ) : null}

        {!isOpen && task.completion_note ? (
          <>
            <SectionHead title="Completion note" />
            <ListCard>
              <Text className="p-4 font-body text-body text-ink">{task.completion_note}</Text>
            </ListCard>
          </>
        ) : null}

        {/* The submit bar clears the phone's own gesture bar; without it the page has to. */}
        {isOpen ? null : <View style={{ height: insets.bottom }} />}
      </Page>

      {/* No submit bar once done or cancelled — the screen becomes read-only. This is the one screen whose bottom chrome
          depends on data. */}
      {isOpen && (
        <SubmitBar
          label={formRoute ? 'Open form' : 'Mark done'}
          onPress={formRoute ? openForm : markDone}
          loading={submitting}
          secondary={isManager ? { label: 'Cancel task', onPress: confirmCancel } : undefined}
        />
      )}
    </View>
  );
}

/** "Yesterday, 08:00". An unreadable date says so instead of "NaN:NaN". */
function dayAndTime(iso: string, now: Date): string {
  const day = dueLabel(iso, now);
  return day ? `${day}, ${formatTime(iso)}` : 'No time set';
}

/** Back button and title. The title wraps: a long task cut short loses the half that matters. */
function TaskHead({ eyebrow, title }: { eyebrow?: string; title: string }) {
  return (
    <View className={`flex-row gap-4 ${eyebrow ? 'items-start' : 'items-center'}`}>
      <HeroButton icon="chevron-left" label="Back" onPress={goBack} />
      <View className="flex-1">
        {eyebrow ? <Text className="font-body text-caption text-onHero">{eyebrow}</Text> : null}
        <Text className="font-heading text-title text-onHero">{title}</Text>
      </View>
    </View>
  );
}
