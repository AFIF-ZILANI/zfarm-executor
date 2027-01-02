import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { TaskRow } from '@/components/task-row';
import { FormCard } from '@/components/ui/form-card';
import { FormScreen } from '@/components/ui/form-screen';
import { EmployeePicker, usePrefillEmployee } from '@/components/ui/employee-picker';
import { DueField } from '@/components/ui/due-field';
import { HousePicker } from '@/components/ui/house-picker';
import { PickerField } from '@/components/ui/picker-field';
import { TextField } from '@/components/ui/text-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { ListCard } from '@/components/ui/page';
import { AppText } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { useProblems } from '@/lib/use-problems';
import { useQueuedSubmit } from '@/lib/use-queued-submit';
import { useSave } from '@/lib/use-save';
import { useGetData, type Paginated } from '@/lib/api';
import { isPastDue } from '@/lib/due-date';
import { formatTime } from '@/lib/format';
import { humanise } from '@/lib/profile-format';
import { routeForTaskType } from '@/lib/task-forms';
import { dueLabel } from '@/lib/tasks-view';
import type { House, Task } from '@/lib/types';

type Location = 'house' | 'other';

const PAST_MESSAGE = 'Pick a time in the future.';

/** The full name when it fits a button, otherwise the first word. */
const shortName = (name: string): string => (name.length <= 18 ? name : (name.split(' ')[0] ?? name));

/** The next quarter-hour at least 30 minutes out, so the common case needs no
 *  time picker at all. docs/layout/15-assign-task.md. */
function defaultDue(): Date {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d;
}

/** docs/layout/15-assign-task.md. The segmented toggle is the UI expression of
 *  the server's rule that house_id/location_note are mutually exclusive — it
 *  makes the invalid combination unrepresentable rather than caught at POST. */
export default function AssignScreen() {
  const params = useLocalSearchParams<{ employee_id?: string }>();
  const { employee: actor } = useSession();
  const submit = useQueuedSubmit();

  const [employee, setEmployee] = usePrefillEmployee(params.employee_id);
  const [task, setTask] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState<Location>('house');
  const [house, setHouse] = useState<House | null>(null);
  const [locationNote, setLocationNote] = useState('');
  const [dueAt, setDueAt] = useState(defaultDue);
  const [duePast, setDuePast] = useState(false);
  const { saving, run } = useSave();

  const { data: tasks, isLoading: tasksLoading, isError: tasksFailed, refetch: refetchTasks } = useGetData<Paginated<Task>>(
    '/tasks?active=true&limit=100',
    ['tasks', 'active'],
  );

  const { shown, attempt, check, reset } = useProblems({
    employee: employee ? undefined : 'Pick who does it.',
    task: task ? undefined : 'Pick the task.',
    title: title.trim() ? undefined : 'Write what to do.',
    where:
      location === 'house' ? (house ? undefined : 'Pick the house.') : locationNote.trim() ? undefined : 'Write where it is.',
    due: duePast ? PAST_MESSAGE : undefined,
  });

  // Tells the manager what the worker will actually see. Assigning "Clean
  // waterers" and expecting a form is the misunderstanding this prevents.
  const formRoute = task ? routeForTaskType(task.task_type?.code) : null;
  const formHint = task
    ? formRoute
      ? `Opens the ${task.task_type?.label?.toLowerCase() ?? 'linked'} form`
      : 'Marked done by hand — no form.'
    : undefined;

  const pickDue = (next: Date) => {
    setDueAt(next);
    setDuePast(isPastDue(next, new Date()));
  };

  const handleSubmit = async () => {
    if (!check() || !employee || !task || !actor) return;
    // The form may have been open a while: check the time again at the moment of sending.
    if (isPastDue(dueAt, new Date())) {
      setDuePast(true);
      return;
    }
    await run('Assigning…', 'Assigned', () =>
      submit({
        endpoint: '/task-assignments',
        body: {
          employee_id: employee.id,
          task_id: task.id,
          title: title.trim(),
          due_at: dueAt.toISOString(),
          ...(description.trim() && { description: description.trim() }),
          ...(location === 'house'
            ? { house_id: house!.id }
            : { location_note: locationNote.trim() }),
        },
      }),
      // Ready for the next one.
      () => {
        reset();
        setTask(null);
        setTitle('');
        setTitleTouched(false);
        setDescription('');
        setHouse(null);
        setLocationNote('');
      },
    );
  };

  const switchLocation = (next: Location) => {
    setLocation(next);
    // Clearing the other side is the point of the toggle — carrying a stale
    // location_note behind a House selection is exactly the state it prevents.
    if (next === 'house') setLocationNote('');
    else setHouse(null);
  };

  const previewReady = !!title.trim();

  return (
    <FormScreen
      title="Assign a task"
      attempt={attempt}
      dirty={!!task || !!title || !!description || !!locationNote || !!house}
      submit={{
        label: employee ? `Assign to ${shortName(employee.profile.name)}` : 'Assign task',
        onPress: handleSubmit,
        saving,
      }}
    >
      {/* Always shown, even when we arrive from someone's page: the manager can see who it is for, and change it. */}
      <FormCard>
        <EmployeePicker value={employee} onChange={setEmployee} label="Assign to" error={shown.employee} />

        <View style={styles.taskBlock}>
          <PickerField
            label="Task"
            value={task}
            error={shown.task}
            options={tasks?.results ?? []}
            getKey={(t) => t.id}
            getLabel={(t) => t.label}
            getSubLabel={(t) => (t.task_type?.label ?? (t.task_type?.code ? humanise(t.task_type.code) : 'No form'))}
            onChange={(t) => {
              setTask(t);
              // Only fills a title the manager hasn't edited. Once touched, it's
              // theirs.
              if (!titleTouched) setTitle(t.label);
            }}
            loading={tasksLoading}
            onRetry={tasksFailed && !tasks ? () => void refetchTasks() : undefined}
            emptyLabel="No tasks defined. Tasks are set up in the admin dashboard."
          />
          {formHint ? (
            <View style={styles.hint}>
              <Icon name={formRoute ? 'info' : 'edit-3'} size={16} color={formRoute ? 'info' : 'muted'} />
              <AppText variant="caption" color={formRoute ? 'info' : 'muted'}>
                {formHint}
              </AppText>
            </View>
          ) : null}
        </View>
      </FormCard>

      <FormCard title="What to do">
        <TextField
          label="Title"
          value={title}
          error={shown.title}
          onChangeText={(t) => {
            setTitle(t);
            setTitleTouched(true);
          }}
          helper="What the worker sees on their list."
        />
        <TextField
          label="Notes (optional)"
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="Anything they should know…"
        />
      </FormCard>

      <FormCard title="Where and when">
        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            Where
          </AppText>
          <SegmentedToggle
            options={[
              { value: 'house', label: 'House' },
              { value: 'other', label: 'Somewhere else' },
            ]}
            value={location}
            onChange={switchLocation}
          />
        </View>

        {location === 'house' ? (
          <HousePicker value={house} onChange={setHouse} error={shown.where} />
        ) : (
          <TextField
            label="Location"
            value={locationNote}
            error={shown.where}
            onChangeText={setLocationNote}
            placeholder="Front gate, feed store…"
          />
        )}

        <View style={styles.group}>
          <AppText variant="eyebrow" color="muted">
            Due
          </AppText>
          <DueField value={dueAt} onChange={pickDue} error={duePast ? PAST_MESSAGE : undefined} />
        </View>
      </FormCard>

      {/* How it will look on the worker's list, so a mistake shows before it is sent. */}
      {previewReady ? (
        <View style={[styles.group, styles.preview]}>
          <AppText variant="h2">
            Preview
          </AppText>
          <ListCard>
            <TaskRow
              task={{ title: title.trim(), house: location === 'house' ? house : null, location_note: location === 'house' ? null : locationNote.trim() }}
              state="open"
              when={formatTime(dueAt.toISOString())}
              note={dueLabel(dueAt.toISOString(), new Date())}
              last
            />
          </ListCard>
        </View>
      ) : null}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  taskBlock: { gap: Spacing.xs },
  hint: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  group: { gap: Spacing.sm },
  preview: { marginTop: Spacing.md },
});
