import { Fragment, useEffect, useState } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useNetworkState } from 'expo-network';
import { useQueryClient } from '@tanstack/react-query';
import { usePreventRemove } from 'expo-router';

import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { QrScanner } from '@/components/ui/qr-scanner';
import { BottleStrip } from '@/components/bottle-strip';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CodeRow, Note, OfflineNote, ScanModeField, ScanResults } from '@/components/scan-parts';
import { FormCard } from '@/components/ui/form-card';
import { ask } from '@/lib/ask';
import { useProblems } from '@/lib/use-problems';
import { FormScreen, HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { NumberField } from '@/components/ui/number-field';
import { Divider, HeroFigure, ListCard, Page, RowIcon, SectionHead } from '@/components/ui/page';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { TextField } from '@/components/ui/text-field';
import { goBack } from '@/lib/nav';
import { ApiError, apiFetch, useGetData, type Paginated } from '@/lib/api';
import { codesNeeded } from '@/lib/lot-split';
import { dayLabel, summarizeLots } from '@/lib/link-summary';
import type { Mode } from '@/lib/scan-actions';
import { useScanSession } from '@/lib/use-scan-session';
import type { PurchaseItem, StockUnit } from '@/lib/types';

const MIN_QUERY = 3;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const quantityLabel = (p: PurchaseItem) => `${Number(p.base_quantity)} ${p.item.unit.toLowerCase()}`;
const lotDate = (p: PurchaseItem) => formatDate(p.purchase.purchase_date);

/**
 * docs/layout/18-link-items.md — bind pre-printed QR codes to the delivery lot
 * they arrived on, standing at the farm gate.
 *
 * Two stages on one screen. With no lot chosen it lists the lots that still
 * need codes, each with a strip of one segment per bottle; finished lots sit
 * below, greyed out and not tappable. Opening a lot shows that strip large, the
 * bottle-size field (until the first link saves the split) and the scan actions.
 *
 * The QR payload IS the StockUnit id (schema.prisma), so a scan needs no
 * lookup step — it goes straight to the bind.
 *
 * **This screen requires a connection**, unlike every other write in the app.
 * Each bind is validated by the server as it happens, because linking the
 * wrong unit to a lot is expensive and silent, and the checks that catch it
 * (already bound, wrong item, lot full, unknown code) only exist server-side.
 */
export default function LinkItemsScreen() {
  const queryClient = useQueryClient();
  const network = useNetworkState();

  const [lotId, setLotId] = useState<string | null>(null);
  const [size, setSize] = useState('');
  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState<Mode>('auto');
  const [manual, setManual] = useState(false);
  const [query, setQuery] = useState('');

  // Start of the phone's day: the server counts, per line, the units linked since then.
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const since = dayStart.toISOString();

  const {
    data: purchaseItems,
    isLoading: lotsLoading,
    isError: lotsFailed,
    refetch: refetchLots,
  } = useGetData<Paginated<PurchaseItem>>(
    `/purchase-items?limit=100&since=${encodeURIComponent(since)}`,
    ['purchase-items', since],
  );

  // StockUnitService.bind rejects a lot whose item isn't QR-tracked. Filter
  // the list rather than explain the 400 afterwards.
  const trackedLots = (purchaseItems?.results ?? []).filter((p) => p.item.is_unit_tracked);
  const linkedOf = (p: PurchaseItem) => p._count?.stockUnits ?? 0;
  const { pending, recent, kpis } = summarizeLots(trackedLots);

  // Derived from the query so the count refreshes after each link, and a lot
  // stays on screen the moment its last code lands.
  const lot = trackedLots.find((p) => p.id === lotId) ?? null;

  // The lot's bottle count: fixed once the first link saved it, until then whatever the size typed gives.
  const typedCount = lot ? codesNeeded(Number(lot.base_quantity), Number(size.replace(',', '.'))) : null;
  const cap = lot?.unit_count ?? typedCount;
  const linkedTotal = lot ? linkedOf(lot) : 0;
  const full = cap !== null && linkedTotal >= cap;
  const unitName = lot?.item.unit.toLowerCase() ?? '';
  // A saved bottle count settles the lot: no resizing, and it completes by itself when the last code
  // links. A lot without one (it predates splits) takes a size here, and is only lockable by hand once
  // every one of those bottles has a code.
  const settled = lot?.unit_count != null;
  const canLink = !full && cap !== null;
  const { shown, attempt, check } = useProblems({ size: cap === null ? 'Enter how much one bottle holds.' : undefined });
  const [completing, setCompleting] = useState(false);

  const trimmed = query.trim();
  const { data: units, isLoading: unitsLoading, isError: unitsFailed, refetch: refetchUnits } = useGetData<Paginated<StockUnit>>(
    manual && trimmed.length >= MIN_QUERY
      ? `/stock-units?q=${encodeURIComponent(trimmed)}&status=PRINTED&limit=25`
      : '',
    ['stock-units', 'search', trimmed],
    { enabled: manual && trimmed.length >= MIN_QUERY },
  );

  const offline = network.isConnected === false;

  const session = useScanSession({
    plan: { action: 'bind', purchaseItemId: lot?.id },
    mode,
    confirmLabel: 'Link',
    commit: async (unit) => {
      await apiFetch(`/stock-units/${unit.id}/bind`, {
        method: 'POST',
        body: JSON.stringify({
          purchase_item_id: lot?.id,
          // Only the first link of a lot sets its split; after that the server already knows it.
          ...(lot?.unit_count == null && cap !== null && { unit_count: cap }),
        }),
      });
    },
    // The lot's linked count (the "N left") is live; anything else showing unassigned units refreshes after.
    refresh: { live: [['purchase-items']], after: [['stock-units']] },
  });

  // The last code in: close the camera after a beat, so the flash and the sound land first.
  useEffect(() => {
    if (!scanning || !full) return;
    const t = setTimeout(() => {
      session.close();
      setScanning(false);
    }, 1500);
    return () => clearTimeout(t);
  }, [scanning, full, session]);

  const markComplete = () => {
    if (!lot || cap === null) return;
    ask(
      'Mark lot complete?',
      `Locks ${lot.item.name} at ${cap} units. You won't be able to link more codes or change the split.`,
      [
        { text: 'Go back', style: 'cancel' },
        {
          text: 'Mark complete',
          onPress: async () => {
            setCompleting(true);
            try {
              await apiFetch(`/purchase-items/${lot.id}/complete`, {
                method: 'POST',
                body: JSON.stringify({ unit_count: cap }),
              });
            } catch (e) {
              // 409 = someone (or a double tap) already locked it; the refresh below shows that.
              if (!(e instanceof ApiError && e.status === 409)) {
                ask('Couldn’t mark complete', e instanceof Error ? e.message : 'Try again.');
                setCompleting(false);
                return;
              }
            }
            try {
              await queryClient.invalidateQueries({ queryKey: ['purchase-items'] });
              setScanning(false);
              setManual(false);
            } finally {
              setCompleting(false);
            }
          },
        },
      ],
    );
  };

  const bindManually = async (id: string) => {
    if (await session.runManual(id)) {
      setQuery('');
      setManual(false);
    }
  };

  // A new lot is a new session — carrying counts across would misreport what
  // went into which delivery.
  const choose = (next: PurchaseItem | null) => {
    setLotId(next?.id ?? null);
    setSize('');
    setManual(false);
    setQuery('');
    session.reset();
  };

  // Picking a lot is a step inside this screen, not a new route -- so while one is open, every
  // "back" (header chevron, Android back, iOS swipe) returns to the lot list instead of leaving.
  usePreventRemove(lot !== null, () => choose(null));

  if (!lot) {
    return (
      <WithSubmitBar>
        <Page
          onRefresh={() => refetchLots()}
          hero={
            <>
              <HeroTitle title="Link items" leading="back" onLeave={goBack} />
              {trackedLots.length > 0 ? (
                <Glass tone="hero" style={styles.heroCard}>
                  <View style={styles.heroMain}>
                    <AppText variant="hero" color="onHero">
                      {kpis.codesToLink}
                    </AppText>
                    <AppText variant="caption" color="onHero">
                      Codes to link
                      {kpis.notSplit > 0
                        ? `, and ${kpis.notSplit} ${kpis.notSplit === 1 ? 'lot needs' : 'lots need'} a bottle size`
                        : ''}
                    </AppText>
                  </View>
                  <View style={styles.heroLine} />
                  <View style={styles.heroFigures}>
                    <HeroFigure value={String(kpis.pendingCount)} label="Pending lots" />
                    <HeroFigure value={String(kpis.linkedToday)} label="Linked today" />
                    <HeroFigure value={`${kpis.completedCount} of ${kpis.totalLots}`} label="Lots done" />
                  </View>
                </Glass>
              ) : null}
            </>
          }
        >
          {lotsLoading ? (
            <View style={styles.list}>
              <Skeleton height={104} />
              <Skeleton height={104} />
            </View>
          ) : lotsFailed && !purchaseItems ? (
            <View style={styles.list}>
              <LoadFailed compact={false} what="the lots" onRetry={() => void refetchLots()} />
            </View>
          ) : trackedLots.length === 0 ? (
            <View style={styles.list}>
              <EmptyState
                icon="package"
                tint="surfaceAlt"
                title="No QR-tracked lots."
                body="Lots are recorded in the admin dashboard."
              />
            </View>
          ) : (
            <>
              <SectionHead title="Pending" />
              {pending.length === 0 ? (
                <EmptyState
                  icon="check-circle"
                  tint="tintGreen"
                  title="Every lot is linked."
                  body="Each bottle on every delivery has a code."
                />
              ) : (
                <ListCard>
                  {pending.map((p, i) => (
                    <Fragment key={p.id}>
                      {i > 0 ? <Divider /> : null}
                      <LotRow lot={p} linked={linkedOf(p)} onPress={() => choose(p)} />
                    </Fragment>
                  ))}
                </ListCard>
              )}

              {recent.length > 0 && (
                <>
                  <SectionHead
                    title="Completed"
                    note={kpis.completedCount > recent.length ? `Latest ${recent.length}` : undefined}
                  />
                  <ListCard>
                    {recent.map((p, i) => (
                      <Fragment key={p.id}>
                        {i > 0 ? <Divider /> : null}
                        <DoneRow lot={p} />
                      </Fragment>
                    ))}
                  </ListCard>
                </>
              )}
            </>
          )}
        </Page>
      </WithSubmitBar>
    );
  }

  const readyToLock = full && !settled;

  return (
    <FormScreen
      title="Link items"
      leading="back"
      attempt={attempt}
      submit={
        offline || (full && settled)
          ? undefined
          : readyToLock
            ? { label: 'Mark lot complete', icon: 'lock', onPress: markComplete, loading: completing }
            : {
                label: 'Scan codes',
                icon: 'camera',
                onPress: () => {
                  if (!check()) return;
                  // Another phone may have linked some since this lot was loaded.
                  void queryClient.invalidateQueries({ queryKey: ['purchase-items'] });
                  setScanning(true);
                },
                secondary: canLink
                  ? { label: manual ? 'Hide typing' : 'Type a code instead', onPress: () => setManual((m) => !m) }
                  : undefined,
              }
      }
    >
      <FormCard>
        <View style={styles.lotHead}>
          <RowIcon icon="package" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{lot.item.name}</AppText>
            <AppText variant="caption" color="muted">
              {quantityLabel(lot)} · {lotDate(lot)} · …{lot.id.slice(-7)}
            </AppText>
          </View>
        </View>

        <View style={styles.progress}>
          <View style={styles.countRow}>
            <AppText variant="hero" color={full ? 'success' : 'ink'}>
              {linkedTotal}
              {cap === null ? '' : ` of ${cap}`}
            </AppText>
            <AppText variant="caption" color="muted">
              {full ? 'all linked' : cap === null ? 'linked' : `${cap - linkedTotal} left`}
            </AppText>
          </View>
          <BottleStrip linked={linkedTotal} total={cap} height={8} />
          {settled ? (
            <AppText variant="caption" color="muted">
              Split into {lot.unit_count} × {Number((Number(lot.base_quantity) / lot.unit_count!).toFixed(2))} {unitName}
            </AppText>
          ) : null}
        </View>

        {settled ? null : (
          <NumberField
            label="Bottle size"
            value={size}
            onChangeText={setSize}
            unit={unitName}
            error={
              size.trim() && cap === null
                ? `${size} ${unitName} doesn't divide ${Number(lot.base_quantity)} ${unitName} evenly.`
                : shown.size
            }
            helper={
              linkedTotal > 0
                ? `${linkedTotal} already linked. How much does one bottle hold?`
                : 'How much one bottle holds. Fixes the split at the first link.'
            }
          />
        )}
      </FormCard>

      {offline ? (
        <OfflineNote what="Linking" />
      ) : readyToLock ? (
        <Note
          icon="check-circle"
          tone="success"
          title={cap === 1 ? 'The only unit is linked.' : `All ${cap} units are linked.`}
          body="Mark the lot complete to lock it: no more codes, no resizing."
        />
      ) : full ? (
        <Note
          icon="check-circle"
          tone="success"
          title={`This lot is complete, with ${linkedTotal} linked.`}
          body="It is locked: no more codes, no resizing. Go back to link another delivery."
        />
      ) : canLink ? (
        <>
          {manual ? (
            <FormCard title="Type a code">
              <TextField
                label="Code"
                value={query}
                onChangeText={setQuery}
                placeholder="e.g. a3f9"
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                helper="For a torn or unreadable label. Part of the code is enough."
              />
              {trimmed.length < MIN_QUERY ? null : unitsLoading ? (
                <Skeleton height={40} />
              ) : unitsFailed && !units ? (
                <LoadFailed what="matching codes" onRetry={() => void refetchUnits()} />
              ) : (units?.results.length ?? 0) === 0 ? (
                <AppText variant="caption" color="muted">
                  No printed, unlinked code matches that. Try fewer characters.
                </AppText>
              ) : (
                units?.results.map((u) => (
                  <CodeRow
                    key={u.id}
                    icon="box"
                    title={`…${u.id.slice(-7)}`}
                    note="Printed, not linked yet"
                    onPress={() => void bindManually(u.id)}
                  />
                ))
              )}
            </FormCard>
          ) : null}
          <FormCard>
            <ScanModeField value={mode} onChange={setMode} />
          </FormCard>
        </>
      ) : null}

      <ScanResults rows={session.rows} done="linked" />

      <QrScanner
        key={session.generation}
        open={scanning}
        onClose={() => {
          session.close();
          setScanning(false);
        }}
        context={lot.item.name}
        onScan={session.onScan}
        rows={session.rows}
        onScanned={session.onScanned}
        pending={session.pending}
        offline={offline}
        remaining={cap === null ? null : Math.max(0, cap - linkedTotal)}
        parallel={session.parallel}
      />
    </FormScreen>
  );
}

/** A finished lot: what it was, how it split, and when its last code went in. */
function DoneRow({ lot }: { lot: PurchaseItem }) {
  return (
    <View style={styles.row}>
      <RowIcon icon="check" tone="success" />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {lot.item.name}
        </AppText>
        <AppText variant="caption" color="muted" numberOfLines={1}>
          {quantityLabel(lot)} · {lot.unit_count} bottles
        </AppText>
      </View>
      {lot.last_linked_at ? (
        <AppText variant="caption" color="muted">
          {dayLabel(lot.last_linked_at)}
        </AppText>
      ) : null}
    </View>
  );
}

/** An open lot in the list: what it is, and how far along its bottles are. */
function LotRow({ lot, linked, onPress }: { lot: PurchaseItem; linked: number; onPress: () => void }) {
  const theme = useTheme();
  const total = lot.unit_count;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${lot.item.name}, ${total === null ? 'not split yet' : `${linked} of ${total} linked`}`}
      style={({ pressed }) => [styles.lotRow, pressed && { backgroundColor: theme.surfaceAlt }]}
    >
      <View style={styles.lotHead}>
        <RowIcon icon="package" />
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {lot.item.name}
          </AppText>
          <AppText variant="caption" color="muted">
            {quantityLabel(lot)} · {lotDate(lot)}
          </AppText>
        </View>
        <Icon name="chevron-right" size={20} color="muted" />
      </View>
      <View style={styles.progress}>
        <BottleStrip linked={linked} total={total} />
        <AppText variant="caption" color="muted">
          {total === null
            ? linked > 0
              ? `${linked} linked · set the bottle size to check it`
              : 'Not split yet · set the bottle size to start'
            : `${linked} of ${total} linked · ${total - linked} left`}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: Spacing.md, marginTop: Spacing.xxl },
  heroCard: { marginTop: Spacing.xl },
  heroMain: { padding: Spacing.md },
  heroLine: { height: 1, marginHorizontal: Spacing.md, backgroundColor: 'rgba(196,220,250,0.32)' },
  heroFigures: { flexDirection: 'row' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md },
  lotRow: { padding: Spacing.md, gap: Spacing.md },
  lotHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  progress: { gap: Spacing.sm },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
});
