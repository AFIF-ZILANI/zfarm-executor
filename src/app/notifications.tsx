/** @jsxImportSource nativewind */
import { Fragment } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { InboxTabs } from '@/components/inbox-tabs';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Divider, HeroButton, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { SyncBanner } from '@/components/ui/sync-banner';
import { apiFetch, useGetData, type Paginated } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { goBack } from '@/lib/nav';
import { groupNotifications, notificationHref, notificationLook, unreadCount } from '@/lib/notifications-view';
import { useSession } from '@/lib/session';
import { NOTIFICATIONS_KEY, UNREAD_KEY } from '@/lib/use-unread-notifications';
import type { AppNotification } from '@/lib/types';
import { useNow } from '@/lib/use-now';

/** What has happened to me: tasks given, points, pay, account changes. Read by tapping; tapping goes where it
 *  is about. The farm's own warnings are the other tab (Alerts). */
export default function NotificationsScreen() {
  const { signedIn } = useSession();
  const queryClient = useQueryClient();
  // Held in state: new Date() during render is impure, and grouping needs one stable "now".
  const [now] = useNow();

  const list = useGetData<Paginated<AppNotification>>('/notifications?limit=50', NOTIFICATIONS_KEY, {
    enabled: signedIn,
  });
  const items = list.data?.results ?? [];
  const unread = unreadCount(items);

  // After logout the session clears before the route unmounts; render nothing rather than flash.
  if (!signedIn) return null;

  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  // Online only, on purpose: reading a notification is not a field record, so it skips the offline outbox.
  // The row flips to read at once; if the server never hears, the next refresh shows it unread again.
  const open = (n: AppNotification) => {
    if (!n.read_at) {
      const readAt = new Date().toISOString();
      queryClient.setQueryData<Paginated<AppNotification>>(NOTIFICATIONS_KEY, (old) =>
        old ? { ...old, results: old.results.map((x) => (x.id === n.id ? { ...x, read_at: readAt } : x)) } : old,
      );
      queryClient.setQueryData<{ count: number }>(UNREAD_KEY, (old) =>
        old ? { count: Math.max(0, old.count - 1) } : old,
      );
      void apiFetch(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {}).finally(settle);
    }
    const href = notificationHref(n);
    if (href) router.push(href as Href);
  };

  const markAll = () => {
    const readAt = new Date().toISOString();
    queryClient.setQueryData<Paginated<AppNotification>>(NOTIFICATIONS_KEY, (old) =>
      old ? { ...old, results: old.results.map((x) => ({ ...x, read_at: x.read_at ?? readAt })) } : old,
    );
    queryClient.setQueryData<{ count: number }>(UNREAD_KEY, { count: 0 });
    void apiFetch('/notifications/read-all', { method: 'POST' }).catch(() => {}).finally(settle);
  };

  const loading = list.isPending && !list.data;
  const failed = list.isError && !list.data;
  const groups = groupNotifications(items, now);

  return (
    <WithSubmitBar>
      <Page
        hero={
          <HeroTitle
            title="Notifications"
            subtitle={list.data ? (unread > 0 ? `${unread} unread` : 'All read') : undefined}
            leading="back"
            onLeave={goBack}
            action={unread > 0 ? <HeroButton icon="check-circle" label="Mark all as read" onPress={markAll} /> : undefined}
          />
        }
        onRefresh={() => Promise.allSettled([list.refetch(), queryClient.invalidateQueries({ queryKey: UNREAD_KEY })])}
      >
        <SyncBanner />
        <View className="mt-6">
          <InboxTabs current="notifications" />
        </View>

        {loading ? (
          <StateCard>
            <View className="gap-6 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={48} />
              ))}
            </View>
          </StateCard>
        ) : failed ? (
          <StateCard>
            <LoadFailed what="notifications" onRetry={() => void list.refetch()} />
          </StateCard>
        ) : groups.length === 0 ? (
          <StateCard>
            <EmptyState
              compact
              icon="bell"
              tint="surfaceAlt"
              title="You're all caught up."
              body="Tasks, points and pay updates for you show up here."
            />
          </StateCard>
        ) : (
          groups.map((group) => (
            <Fragment key={group.title}>
              <SectionHead title={group.title} />
              <ListCard>
                {group.items.map((n, i) => (
                  <Fragment key={n.id}>
                    {i > 0 ? <Divider /> : null}
                    <NotificationRow notification={n} onPress={() => open(n)} />
                  </Fragment>
                ))}
              </ListCard>
            </Fragment>
          ))
        )}
      </Page>
    </WithSubmitBar>
  );
}

/** Unread stands out by its weight and a dot; a screen reader says "Unread". */
function NotificationRow({ notification: n, onPress }: { notification: AppNotification; onPress: () => void }) {
  const look = notificationLook(n.kind);
  const isUnread = !n.read_at;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[isUnread ? 'Unread' : null, n.title, n.body].filter(Boolean).join('. ')}
      className="flex-row items-center gap-4 p-4 active:bg-background"
    >
      <RowIcon icon={look.icon} tone={look.tone} />
      <View className="flex-1">
        <Text className={`text-body text-ink ${isUnread ? 'font-body-medium' : 'font-body'}`}>{n.title}</Text>
        {n.body ? (
          <Text className="font-body text-caption text-ink" numberOfLines={2}>
            {n.body}
          </Text>
        ) : null}
        <Text className="font-body text-caption text-muted">{formatRelative(n.created_at)}</Text>
      </View>
      {isUnread ? <View className="rounded-full bg-primary" style={{ width: 8, height: 8 }} /> : null}
    </Pressable>
  );
}
