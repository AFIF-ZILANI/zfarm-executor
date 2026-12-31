/** @jsxImportSource nativewind */
import { Fragment, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { Divider, HeroFigure, HeroRule, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { Spacing } from '@/constants/theme';
import { formatRelative } from '@/lib/format';
import { goBack } from '@/lib/nav';
import { discardDeadLetter, retryDeadLetter, type OutboxRow } from '@/lib/outbox';
import { describeOutboxRow, plainReason } from '@/lib/outbox-describe';
import { useSession } from '@/lib/session';
import { useGetAllPages } from '@/lib/api';
import type { Item } from '@/lib/types';
import { SUMMARY_KEY, triggerFlush, useOutboxRows, useOutboxSummary } from '@/lib/use-outbox';
import { ask } from '@/lib/ask';

/** docs/navigation-redesign-design.md Phase 2 — what is waiting to send, what failed and why. */
export default function SyncCenterScreen() {
  // So queued feed moves and draws read in bags; an item the cache doesn't know just shows its unit.
  const { data: itemsPage } = useGetAllPages<Item>('/items?is_active=true', ['items', 'active']);
  const items = itemsPage?.results ?? [];
  const queryClient = useQueryClient();
  const { signedIn } = useSession();
  const { data: summary } = useOutboxSummary();
  const rows = useOutboxRows();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // After logout the session clears before the route unmounts; render nothing rather than flash.
  if (!signedIn) return null;

  const failed = rows?.failed ?? [];
  const pending = rows?.pending ?? [];
  const lastSynced = summary?.lastSyncedAt ? `Last upload ${formatRelative(new Date(summary.lastSyncedAt))}` : 'No uploads yet';

  const syncNow = async () => {
    setSyncing(true);
    try {
      await triggerFlush(queryClient);
    } finally {
      setSyncing(false);
    }
  };

  const retry = async (row: OutboxRow) => {
    setBusyKey(row.key);
    try {
      await retryDeadLetter(row.key);
      await triggerFlush(queryClient);
    } catch (e) {
      ask('Not done', e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusyKey(null);
    }
  };

  const discard = (row: OutboxRow) => {
    ask('Discard this record?', 'It was never saved on the server, and it will not be sent.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await discardDeadLetter(row.key);
              await queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
            } catch (e) {
              ask('Not done', e instanceof Error ? e.message : 'Something went wrong. Try again.');
            }
          })();
        },
      },
    ]);
  };

  const hero = (
    <>
      <HeroTitle title="Sync center" subtitle={lastSynced} leading="back" onLeave={goBack} />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <View className="flex-row">
          <HeroFigure value={rows ? String(pending.length) : '–'} label="Waiting to send" />
          <HeroRule />
          <HeroFigure value={rows ? String(failed.length) : '–'} label="Couldn't send" />
        </View>
      </Glass>
    </>
  );

  return (
    <WithSubmitBar
      bar={
        pending.length > 0
          ? { label: 'Sync now', icon: 'refresh-cw', onPress: () => void syncNow(), loading: syncing }
          : undefined
      }
    >
      <Page hero={hero}>
        {rows && failed.length === 0 && pending.length === 0 ? (
          <StateCard>
            <EmptyState
              compact
              icon="check-circle"
              tint="tintGreen"
              title="Everything is sent."
              body="Nothing is waiting on this phone."
            />
          </StateCard>
        ) : null}

        {failed.length > 0 ? (
          <>
            <SectionHead title="Couldn't send" note={String(failed.length)} />
            <ListCard>
              {failed.map((row, i) => (
                <Fragment key={row.key}>
                  {i > 0 ? <Divider /> : null}
                  <RecordRow row={row} items={items} tone="critical">
                    <Text className="font-body text-caption text-error">{plainReason(row.last_error)}</Text>
                  </RecordRow>
                  <View className="flex-row gap-2 px-4 pb-4">
                    <View className="flex-1">
                      <Button variant="ghost" label="Discard" onPress={() => discard(row)} disabled={busyKey === row.key} block />
                    </View>
                    <View className="flex-1">
                      <Button
                        variant="secondary"
                        label="Retry"
                        icon="rotate-cw"
                        onPress={() => void retry(row)}
                        loading={busyKey === row.key}
                        block
                      />
                    </View>
                  </View>
                </Fragment>
              ))}
            </ListCard>
          </>
        ) : null}

        {pending.length > 0 ? (
          <>
            <SectionHead title="Waiting to send" note={String(pending.length)} />
            <ListCard>
              {pending.map((row, i) => (
                <Fragment key={row.key}>
                  {i > 0 ? <Divider /> : null}
                  <RecordRow row={row} items={items} tone="warning" />
                </Fragment>
              ))}
            </ListCard>
            <Text className="mt-4 font-body text-caption text-muted">These send by themselves when you&apos;re online.</Text>
          </>
        ) : null}
      </Page>
    </WithSubmitBar>
  );
}

/** One record still on this phone: what it is, when it was made, and (as `children`) why it was refused. */
function RecordRow({
  row,
  items,
  tone,
  children,
}: {
  row: OutboxRow;
  items: Item[];
  tone: 'critical' | 'warning';
  children?: ReactNode;
}) {
  const { title, detail } = describeOutboxRow(row, items);
  return (
    <View className="flex-row gap-4 p-4">
      <RowIcon icon={tone === 'critical' ? 'alert-circle' : 'clock'} tone={tone} />
      <View className="flex-1">
        <Text className="font-body-medium text-body text-ink">{title}</Text>
        {detail ? <Text className="font-body text-caption text-ink">{detail}</Text> : null}
        <Text className="font-body text-caption text-muted">Recorded {formatRelative(new Date(row.created_at))}</Text>
        {children}
      </View>
    </View>
  );
}
