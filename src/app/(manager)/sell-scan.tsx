import { Fragment, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { useQueryClient } from '@tanstack/react-query';
import { usePreventRemove } from 'expo-router';

import { BottleStrip } from '@/components/bottle-strip';
import { saleDate } from '@/components/sale-parts';
import { Note, OfflineNote, ScanModeField, ScanResults } from '@/components/scan-parts';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { FormCard } from '@/components/ui/form-card';
import { FormScreen, HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { Icon } from '@/components/ui/icon';
import { Divider, ListCard, Page, SectionHead, StateCard } from '@/components/ui/page';
import { QrScanner, type ScanLabels } from '@/components/ui/qr-scanner';
import { Skeleton } from '@/components/ui/skeleton';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { AppText } from '@/components/ui/text';
import { FontFamily, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiFetch, useGetData } from '@/lib/api';
import { goBack } from '@/lib/nav';
import { saleProgress } from '@/lib/sale-scan';
import type { Mode } from '@/lib/scan-actions';
import { useScanSession } from '@/lib/use-scan-session';
import type { ScanResult, ScanSale, ScanSaleDetail } from '@/lib/types';

const LABELS: ScanLabels = {
  done: 'scanned',
  flashOk: 'Scanned',
  offlineTitle: 'Selling needs a connection.',
  offlineBody: 'Each pack is checked against the server as you scan.',
  hint: 'Point the camera at a pack. The camera stays open, so scan one after another.',
  full: 'All packs scanned for this sale',
};

/**
 * QR sales recorded on the dashboard wait here until their packs are scanned out. Each scan is one pack:
 * the server checks it is sealed and on the sale, then takes it out of stock and marks it sold.
 *
 * Two stages on one screen, like Link items: the waiting sales, then one sale with its pack strips and
 * the scanner. Online only -- each pack is checked by the server as it is scanned. No prices here:
 * managers never see sales money.
 */
export default function SellScanScreen() {
  const queryClient = useQueryClient();
  const network = useNetworkState();
  const offline = network.isConnected === false;

  const [saleId, setSaleId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState<Mode>('auto');

  const { data: waiting, isLoading, isError, refetch } = useGetData<ScanSale[]>('/sale-scans', ['sale-scans']);
  const saleQ = useGetData<ScanSaleDetail>(`/sale-scans/${saleId ?? ''}`, ['sale-scans', saleId], {
    enabled: saleId !== null,
  });
  const sale = saleQ.data;

  const progress = sale ? saleProgress(sale) : null;
  const done = progress?.done ?? false;

  const session = useScanSession({
    plan: { action: 'sell' },
    mode,
    confirmLabel: 'Sell this pack',
    commit: async (unit) => {
      await apiFetch<ScanResult>(`/sale-scans/${saleId}/scan`, {
        method: 'POST',
        body: JSON.stringify({ stock_unit_id: unit.id }),
      });
    },
    // The sale's counts are live; the waiting list and stock lists catch up when scanning stops.
    refresh: { live: [['sale-scans', saleId]], after: [['sale-scans'], ['stock-units']] },
  });

  // The last pack in: close the camera after a beat, so the flash and the sound land first.
  useEffect(() => {
    if (!scanning || !done) return;
    const t = setTimeout(() => {
      session.close();
      setScanning(false);
    }, 1500);
    return () => clearTimeout(t);
  }, [scanning, done, session]);

  const choose = (next: string | null) => {
    setSaleId(next);
    session.reset();
  };

  // Opening a sale is a step inside this screen: every "back" returns to the list instead of leaving.
  usePreventRemove(saleId !== null, () => choose(null));

  if (saleId === null) {
    const sales = waiting ?? [];
    const left = sales.reduce((sum, s) => {
      const { needed, scanned } = saleProgress(s);
      return sum + needed - scanned;
    }, 0);
    return (
      <WithSubmitBar>
        <Page
          onRefresh={() => refetch()}
          hero={
            <>
              <HeroTitle title="Sold packs" leading="back" onLeave={goBack} />
              {sales.length > 0 ? (
                <Glass tone="hero" style={styles.heroCard}>
                  <AppText variant="hero" color="onHero">
                    {left}
                  </AppText>
                  <AppText variant="caption" color="onHero">
                    {left === 1 ? 'Pack' : 'Packs'} to scan out, on {sales.length} {sales.length === 1 ? 'sale' : 'sales'}
                  </AppText>
                </Glass>
              ) : null}
            </>
          }
        >
          {isLoading ? (
            <StateCard>
              <View style={styles.loading}>
                <Skeleton height={72} />
                <Skeleton height={72} />
              </View>
            </StateCard>
          ) : isError && !waiting ? (
            <StateCard>
              <LoadFailed what="the sold packs" onRetry={() => void refetch()} />
            </StateCard>
          ) : sales.length === 0 ? (
            <StateCard>
              <EmptyState
                compact
                icon="check-circle"
                tint="tintGreen"
                title="No packs waiting."
                body="When a QR sale is recorded on the dashboard, its packs show up here to scan out."
              />
            </StateCard>
          ) : (
            <>
              <SectionHead title="Waiting" note={String(sales.length)} />
              <ListCard>
                {sales.map((s, i) => (
                  <Fragment key={s.id}>
                    {i > 0 ? <Divider /> : null}
                    <SaleRow sale={s} onPress={() => choose(s.id)} />
                  </Fragment>
                ))}
              </ListCard>
            </>
          )}
        </Page>
      </WithSubmitBar>
    );
  }

  return (
    <FormScreen
      title="Sold packs"
      leading="back"
      submit={
        !sale || offline || done
          ? undefined
          : {
              label: 'Scan packs',
              icon: 'camera',
              onPress: () => {
                // Another phone may have scanned some since this sale was loaded.
                void queryClient.invalidateQueries({ queryKey: ['sale-scans', saleId] });
                setScanning(true);
              },
            }
      }
    >
      {!sale || !progress ? (
        <ListCard>
          {saleQ.isError ? (
            <LoadFailed what="this sale" onRetry={() => void saleQ.refetch()} />
          ) : (
            <View style={styles.loading}>
              <Skeleton height={48} />
              <Skeleton height={48} />
            </View>
          )}
        </ListCard>
      ) : (
        <>
          <FormCard>
            <View>
              <AppText variant="bodyStrong">{sale.customer_name ?? 'Walk-in'}</AppText>
              <AppText variant="caption" color="muted">
                Sold on {saleDate(sale.sale_date)}
              </AppText>
            </View>
            <View style={styles.countRow}>
              <AppText variant="hero" color={done ? 'success' : 'ink'}>
                {progress.scanned} of {progress.needed}
              </AppText>
              <AppText variant="caption" color="muted">
                {done ? 'all scanned' : `${progress.needed - progress.scanned} left to scan`}
              </AppText>
            </View>
            {sale.lines.map((l) => (
              <LineStrip key={l.id} line={l} />
            ))}
          </FormCard>

          {offline ? (
            <OfflineNote what="Scanning" />
          ) : done ? (
            <Note
              icon="check-circle"
              tone="success"
              title="All packs scanned."
              body="They are out of stock and marked sold. Go back for the next sale."
            />
          ) : (
            <FormCard>
              <ScanModeField value={mode} onChange={setMode} />
            </FormCard>
          )}

          <ScanResults rows={session.rows} done="sold" />

          {sale.bottles.length > 0 ? (
            <FormCard title="Out of stock" hint={`${sale.bottles.length} scanned`}>
              {sale.bottles.map((b) => (
                <View key={b.id} style={styles.bottle}>
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {sale.lines.find((l) => l.id === b.line_id)?.item_name}
                    </AppText>
                    <AppText variant="caption" color="muted">
                      …{b.id.slice(-7)}
                    </AppText>
                  </View>
                  <AppText variant="caption" color="muted">
                    {Number(b.size)} {b.unit.toLowerCase()}
                  </AppText>
                </View>
              ))}
            </FormCard>
          ) : null}

          <QrScanner
            key={session.generation}
            open={scanning}
            onClose={() => {
              session.close();
              setScanning(false);
            }}
            context={sale.customer_name ?? 'Walk-in'}
            onScan={session.onScan}
            labels={LABELS}
            rows={session.rows}
            onScanned={session.onScanned}
            pending={session.pending}
            offline={offline}
            remaining={Math.max(0, progress.needed - progress.scanned)}
            parallel={session.parallel}
          />
        </>
      )}
    </FormScreen>
  );
}

/** One item of a sale: its name, its count, and a strip with one segment per pack. */
function LineStrip({ line: l }: { line: ScanSale['lines'][number] }) {
  return (
    <View style={styles.line}>
      <View style={styles.lineHead}>
        <AppText variant="caption" numberOfLines={1} style={styles.flex}>
          {l.item_name}
        </AppText>
        <AppText variant="caption" color={l.scanned >= l.quantity ? 'success' : 'muted'}>
          {l.scanned} of {l.quantity}
        </AppText>
      </View>
      <BottleStrip linked={l.scanned} total={l.quantity} />
    </View>
  );
}

/** A waiting sale: who bought it, when, and one strip per item. */
function SaleRow({ sale, onPress }: { sale: ScanSale; onPress: () => void }) {
  const theme = useTheme();
  const { scanned, needed } = saleProgress(sale);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${sale.customer_name ?? 'Walk-in'}, ${scanned} of ${needed} packs scanned`}
      style={({ pressed }) => [styles.sale, pressed && { backgroundColor: theme.surfaceAlt }]}
    >
      <View style={styles.saleHead}>
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {sale.customer_name ?? 'Walk-in'}
          </AppText>
          <AppText variant="caption" color="muted">
            Sold on {saleDate(sale.sale_date)}
          </AppText>
        </View>
        <AppText variant="bodyStrong" style={styles.count}>
          {needed - scanned} left
        </AppText>
        <Icon name="chevron-right" size={20} color="muted" />
      </View>
      {sale.lines.map((l) => (
        <LineStrip key={l.id} line={l} />
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heroCard: { marginTop: Spacing.xxl, padding: Spacing.md },
  loading: { gap: Spacing.xxl, padding: Spacing.md },
  sale: { padding: Spacing.md, gap: Spacing.md },
  saleHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  count: { fontFamily: FontFamily.sansSemiBold },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  line: { gap: Spacing.xs },
  lineHead: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md },
  bottle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
});
