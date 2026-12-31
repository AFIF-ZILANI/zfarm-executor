/** @jsxImportSource nativewind */
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import Animated, { FadeIn } from 'react-native-reanimated';
import Feather from '@expo/vector-icons/Feather';

import { InboxTabs } from '@/components/inbox-tabs';
import { Button } from '@/components/ui/button';
import { Chips } from '@/components/ui/chips';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import type { IconName } from '@/components/ui/icon';
import { Divider, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { SyncBanner } from '@/components/ui/sync-banner';
import { useTheme } from '@/hooks/use-theme';
import {
  alertTarget,
  alertTypeLabel,
  canResolveByHand,
  countByLevel,
  filterAlerts,
  levelWord,
  sortAlerts,
  unseenAlerts,
  type LevelFilter,
} from '@/lib/alerts-view';
import { ApiError, apiFetch, useGetData, type Paginated } from '@/lib/api';
import { goBack } from '@/lib/nav';
import { useActiveAlerts } from '@/lib/queries';
import { can } from '@/lib/permissions';
import { useSeenAlerts } from '@/lib/use-seen-alerts';
import { formatRelative } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { AlertLevel, FarmAlert } from '@/lib/types';

const LEVEL_LOOK: Record<AlertLevel, { icon: IconName; tone: 'critical' | 'warning' | 'primary' }> = {
  CRITICAL: { icon: 'alert-octagon', tone: 'critical' },
  WARNING: { icon: 'alert-triangle', tone: 'warning' },
  INFO: { icon: 'info', tone: 'primary' },
};

const FILTERS: { value: LevelFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'WARNING', label: 'Warning' },
  { value: 'INFO', label: 'Info' },
];

type AlertRowProps = {
  alert: FarmAlert;
  resolved: boolean;
  /** Not yet seen on this phone. */
  isNew?: boolean;
  /** Present for a manager on an active alert. Throws when the server could not be reached. */
  onResolve?: () => Promise<void>;
};

/** One alert. Tap to read the whole description and reach what it is about; the severity is an icon AND a word,
 *  and a new alert says so in words as well. */
function AlertRow({ alert, resolved, isNew, onResolve }: AlertRowProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const look = LEVEL_LOOK[alert.level];
  const when = formatRelative(resolved ? (alert.resolved_at ?? alert.issued_at) : alert.issued_at);
  const target = resolved ? null : alertTarget(alert);

  const resolve = async () => {
    if (!onResolve) return;
    setBusy(true);
    setFailed(false);
    try {
      await onResolve();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[isNew ? 'New' : null, resolved ? 'Resolved' : levelWord(alert.level), alert.title, alert.description]
          .filter(Boolean)
          .join('. ')}
        className="flex-row gap-4 p-4 active:bg-background"
      >
        <RowIcon icon={resolved ? 'check-circle' : look.icon} tone={resolved ? 'primary' : look.tone} />
        <View className="flex-1">
          <Text className={`font-body-medium text-body ${resolved ? 'text-muted' : 'text-ink'}`}>{alert.title}</Text>
          {alert.description ? (
            <Text className="font-body text-caption text-ink" numberOfLines={open ? undefined : 2}>
              {alert.description}
            </Text>
          ) : null}
          <Text className="font-body text-caption text-muted">
            {isNew ? <Text className="font-body-medium text-primary">New, </Text> : null}
            {[resolved ? 'Resolved' : levelWord(alert.level), alertTypeLabel(alert.type), when].join(', ')}
          </Text>
        </View>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={24} color={theme.muted} />
      </Pressable>

      {open && (target || onResolve) ? (
        <Animated.View entering={FadeIn.duration(180)}>
          <View className="gap-2 px-4 pb-4">
            {target ? (
              <Button
                label={target.label}
                variant="secondary"
                icon="arrow-right"
                onPress={() => router.push(target.href as Href)}
                block
              />
            ) : null}
            {onResolve && !confirming ? (
              <Button label="Mark resolved" variant="ghost" onPress={() => setConfirming(true)} block />
            ) : null}
            {onResolve && confirming ? (
              <>
                <Text className={`text-center font-body text-caption ${failed ? 'text-error' : 'text-muted'}`}>
                  {failed ? "Couldn't reach the server. Try again." : 'Resolve this alert for everyone?'}
                </Text>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Button label="Cancel" variant="ghost" disabled={busy} onPress={() => setConfirming(false)} block />
                  </View>
                  <View className="flex-1">
                    <Button label="Resolve" variant="secondary" loading={busy} onPress={() => void resolve()} block />
                  </View>
                </View>
              </>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** docs/navigation-redesign-design.md Phase 3 — the farm's alerts, read-only. Severity is an icon AND a word. */
export default function AlertsScreen() {
  const { signedIn, employee } = useSession();
  const isManager = can(employee?.role, 'assign_task');
  const queryClient = useQueryClient();
  const { seen, markSeen } = useSeenAlerts();
  const [filter, setFilter] = useState<LevelFilter>('ALL');
  const [showResolved, setShowResolved] = useState(false);

  // Same URL and key as Home's bell, so the cache is shared and the badge and list agree.
  const active = useActiveAlerts();
  const resolved = useGetData<Paginated<FarmAlert>>('/alerts?status=RESOLVED&limit=20', ['alerts', 'resolved']);

  const activeAll = sortAlerts(active.data?.results ?? []);

  // What the person has now been shown, saved when they leave so the "New" tags stay put during the visit.
  const shownIds = useRef<string[]>([]);
  useEffect(() => {
    shownIds.current = activeAll.map((a) => a.id);
  });
  useFocusEffect(
    useCallback(() => {
      // Coming back from a task or house that was just dealt with: refresh now, so an alert the server has
      // already cleared (a cancelled task's overdue alert) is gone, not left showing from the cache.
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
      return () => {
        void markSeen(shownIds.current);
      };
    }, [markSeen, queryClient]),
  );

  // After logout the session clears before the route unmounts; render nothing rather than flash.
  if (!signedIn) return null;

  const newIds = new Set(seen ? unseenAlerts(activeAll, seen).map((a) => a.id) : []);
  const counts = countByLevel(activeAll);
  const activeList = filterAlerts(activeAll, filter);
  const resolvedList = sortAlerts(resolved.data?.results ?? [], false);

  // Online only, on purpose: resolving is a manager's supervisory call, not a field record, so it
  // does not go through the offline outbox. Already-resolved (409) counts as done.
  const resolveAlert = async (id: string) => {
    try {
      await apiFetch(`/alerts/${id}/resolve`, { method: 'POST' });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) throw err;
    }
    await queryClient.invalidateQueries({ queryKey: ['alerts'] });
  };

  // Resolved is optional: only the Active list gates loading and failure.
  const loading = active.isPending && !active.data;
  const failed = active.isError && !active.data;

  const subtitle = active.data
    ? [
        counts.CRITICAL > 0 ? `${counts.CRITICAL} critical` : null,
        counts.WARNING > 0 ? `${counts.WARNING} ${counts.WARNING === 1 ? 'warning' : 'warnings'}` : null,
      ]
        .filter(Boolean)
        .join(', ') || 'Nothing urgent'
    : undefined;

  return (
    <WithSubmitBar>
      <Page
        hero={<HeroTitle title="Alerts" subtitle={subtitle} leading="back" onLeave={goBack} />}
        onRefresh={() => Promise.allSettled([active.refetch(), resolved.refetch()])}
      >
        <SyncBanner />
        <View className="mt-6">
          <InboxTabs current="alerts" />
        </View>

        {loading ? (
          <StateCard>
            <View className="gap-6 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={64} />
              ))}
            </View>
          </StateCard>
        ) : failed ? (
          <StateCard>
            <LoadFailed what="alerts" onRetry={() => void Promise.all([active.refetch(), resolved.refetch()])} />
          </StateCard>
        ) : (
          <>
            {activeAll.length > 0 ? (
              <View className="mt-4">
                <Chips
                  options={FILTERS.map((f) => ({ ...f, count: counts[f.value] }))}
                  value={filter}
                  onChange={setFilter}
                />
              </View>
            ) : null}

            {activeList.length === 0 ? (
              <StateCard>
                <EmptyState
                  compact
                  icon="check-circle"
                  tint="tintGreen"
                  title={filter === 'ALL' ? 'No active alerts.' : `No ${levelWord(filter).toLowerCase()} alerts.`}
                  body="Anything that needs attention shows up here."
                />
              </StateCard>
            ) : (
              <View className="mt-4">
                <ListCard>
                  {activeList.map((a, i) => (
                    <Fragment key={a.id}>
                      {i > 0 ? <Divider /> : null}
                      <AlertRow
                        alert={a}
                        resolved={false}
                        isNew={newIds.has(a.id)}
                        onResolve={isManager && canResolveByHand(a) ? () => resolveAlert(a.id) : undefined}
                      />
                    </Fragment>
                  ))}
                </ListCard>
              </View>
            )}

            {resolvedList.length > 0 ? (
              <>
                <SectionHead
                  title="Resolved"
                  note={String(resolvedList.length)}
                  action={showResolved ? 'Hide' : 'Show'}
                  onAction={() => setShowResolved((o) => !o)}
                />
                {showResolved ? (
                  <ListCard>
                    {resolvedList.map((a, i) => (
                      <Fragment key={a.id}>
                        {i > 0 ? <Divider /> : null}
                        <AlertRow alert={a} resolved />
                      </Fragment>
                    ))}
                  </ListCard>
                ) : null}
              </>
            ) : null}

            <Text className="mt-4 font-body text-caption text-muted">
              Alerts clear on their own once the issue is fixed.
            </Text>
          </>
        )}
      </Page>
    </WithSubmitBar>
  );
}
