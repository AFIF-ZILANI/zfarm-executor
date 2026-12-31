/** @jsxImportSource nativewind */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';

import { InfoRow, openLink } from '@/components/profile-parts';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadFailed } from '@/components/ui/empty-state';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import type { IconName } from '@/components/ui/icon';
import { Divider, HeroBar, ListCard, Page, RowIcon, SectionHead, StateCard } from '@/components/ui/page';
import { Skeleton } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useGetData } from '@/lib/api';
import { formatMoney, formatRelative, formatTime } from '@/lib/format';
import { tick } from '@/lib/haptics';
import { goBack } from '@/lib/nav';
import { formatDate, humanise } from '@/lib/profile-format';
import { formatBalance } from '@/lib/stock-summary';
import {
  expiryState,
  lotCodesSummary,
  movementTitle,
  unitLeft,
  unitStatus,
  usageTitle,
  type UnitProfile,
} from '@/lib/unit-profile';
import { useNow } from '@/lib/use-now';

/** "2 Nov 2026 · 14:30" for an instant. */
const stamp = (iso: string) => `${formatDate(iso) ?? ''} · ${formatTime(iso)}`;

/** stock-unit/:id -- everything known about one coded unit: what it is, where it is and how much is left,
 *  the purchase it came from, and every move and use. Opened from "Look up a code". */
export default function StockUnitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const [now, setNow] = useNow();
  const [copied, setCopied] = useState(false);
  const q = useGetData<UnitProfile>(`/stock-units/${id}/profile`, ['stock-unit-profile', id]);
  const p = q.data;

  const refresh = () => {
    setNow(new Date());
    return q.refetch();
  };

  const copy = async () => {
    await Clipboard.setStringAsync(id).catch(() => {});
    tick();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!p) {
    return (
      <Page hero={<HeroTitle title="Item details" leading="back" onLeave={goBack} />} onRefresh={refresh}>
        <StateCard>
          {q.isError ? (
            <LoadFailed what="this code" onRetry={() => void q.refetch()} />
          ) : (
            <View className="gap-6 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={48} />
              ))}
            </View>
          )}
        </StateCard>
      </Page>
    );
  }

  const category = p.item?.category ?? null;
  const status = unitStatus(p.status, category);
  const left = unitLeft(p);
  const expiry = expiryState(p.lot?.expiration_date ?? null, now);

  // What it is, its state, how much is left, and the code to copy.
  const hero = (
    <>
      <HeroTitle
        title={p.item?.name ?? 'Unlinked code'}
        subtitle={category ? humanise(category) : undefined}
        leading="back"
        onLeave={goBack}
      />
      <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
        <View className="p-4">
          <Text className="font-body-semibold text-figure text-onHero">{status.label}</Text>
          {left ? (
            <>
              <Text className="mb-4 font-body text-caption text-onHero">{left.text} left</Text>
              <HeroBar ratio={left.share} />
            </>
          ) : null}
        </View>
        <View className="mx-4 h-px bg-onHero/30" />
        <Pressable
          onPress={() => void copy()}
          accessibilityRole="button"
          accessibilityLabel={copied ? 'Copied' : 'Copy the full code'}
          className="min-h-tap flex-row items-center gap-4 px-4 active:opacity-70"
        >
          <Text className="flex-1 font-body text-caption text-onHero" numberOfLines={1} ellipsizeMode="middle">
            {id}
          </Text>
          <Feather name={copied ? 'check' : 'copy'} size={16} color={theme.onHero} />
          <Text className="font-body-medium text-caption text-onHero">{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={refresh}>
      {expiry ? (
        <View
          className={`mt-6 flex-row items-center gap-4 rounded p-4 ${
            expiry.tone === 'critical' ? 'bg-errorFill' : 'bg-warningFill'
          }`}
        >
          <Feather name="alert-triangle" size={24} color={expiry.tone === 'critical' ? theme.critical : theme.warning} />
          <Text
            className={`flex-1 font-body-medium text-body ${expiry.tone === 'critical' ? 'text-error' : 'text-warning'}`}
          >
            {expiry.label}. Check before using.
          </Text>
        </View>
      ) : null}

      {!p.item ? (
        <StateCard>
          <EmptyState
            compact
            icon="link"
            tint="tintAmber"
            title="This code isn't linked to a purchase yet."
            body="A manager links printed codes to a delivery with Link items. Until then there's nothing else to show."
          />
        </StateCard>
      ) : (
        <>
          {p.location ? (
            <>
              <SectionHead
                title={
                  p.status === 'CONSUMED' || p.status === 'DISPOSED' || p.status === 'SOLD'
                    ? 'Last seen at'
                    : 'Where it is now'
                }
              />
              <ListCard>
                <View className="flex-row items-center gap-4 p-4">
                  <RowIcon icon={p.location.type === 'HOUSE' ? 'home' : 'archive'} />
                  <View className="flex-1">
                    <Text className="font-body-medium text-body text-ink">{p.location.name}</Text>
                    {p.location.since ? (
                      <Text className="font-body text-caption text-muted">
                        {p.location.type === 'HOUSE' ? 'Arrived' : 'Since'} {formatRelative(p.location.since)}
                      </Text>
                    ) : null}
                  </View>
                </View>
                {p.asset ? (
                  <>
                    <Divider />
                    <Text className="p-4 font-body text-caption text-muted">
                      Equipment record: {p.asset.name}, {humanise(p.asset.status).toLowerCase()}
                    </Text>
                  </>
                ) : null}
              </ListCard>
            </>
          ) : null}

          {p.purchase && p.lot ? (
            <>
              <SectionHead title="Purchase" />
              <ListCard>
                <InfoRow label="Bought on" value={formatDate(p.purchase.purchase_date)} />
                <InfoRow
                  label="Supplier"
                  value={
                    p.purchase.supplier
                      ? [p.purchase.supplier.name, p.purchase.supplier.company].filter(Boolean).join(' · ')
                      : 'Not recorded'
                  }
                />
                {p.purchase.supplier?.mobile ? (
                  <InfoRow
                    label="Supplier phone"
                    value={p.purchase.supplier.mobile}
                    icon="phone"
                    onPress={() => openLink(`tel:${p.purchase!.supplier!.mobile}`)}
                  />
                ) : null}
                <InfoRow label="Invoice" value={p.purchase.invoice_no ?? 'None'} />
                {/* Prices come only to managers; for a worker the server sends them empty. */}
                {p.lot.cost_per_unit || p.lot.unit_price ? (
                  <InfoRow
                    label="Price"
                    value={
                      p.lot.cost_per_unit
                        ? `${formatMoney(p.lot.cost_per_unit)} each`
                        : `${formatMoney(p.lot.unit_price!)} per ${(p.lot.unit_label ?? humanise(p.lot.unit)).toLowerCase()}`
                    }
                  />
                ) : null}
                <InfoRow
                  label="Lot"
                  value={`${formatBalance(Number(p.lot.quantity))} ${(p.lot.unit_label ?? humanise(p.lot.unit)).toLowerCase()}${
                    p.lot.total_price ? ` · ${formatMoney(p.lot.total_price)}` : ''
                  }`}
                />
                {p.lot.mfg_date ? <InfoRow label="Made on" value={formatDate(p.lot.mfg_date)} /> : null}
                {p.lot.expiration_date ? <InfoRow label="Expires" value={formatDate(p.lot.expiration_date)} /> : null}
                <InfoRow label="Bought into" value={p.purchase.warehouse} />
                <InfoRow label="Recorded by" value={p.purchase.recorded_by} last={!p.bound_at} />
                {p.bound_at ? (
                  <InfoRow
                    label="Code linked"
                    value={`${formatDate(p.bound_at)}${p.bound_by ? ` · ${p.bound_by}` : ''}`}
                    last
                  />
                ) : null}
              </ListCard>
            </>
          ) : null}

          {p.lot && Object.keys(p.lot.codes).length > 0 ? (
            <>
              <SectionHead title="Codes in this lot" />
              <ListCard>
                <InfoRow
                  label={`${Object.values(p.lot.codes).reduce((a, b) => a + (b ?? 0), 0)} codes`}
                  value={lotCodesSummary(p.lot.codes, category)}
                  last={!p.remaining || category === 'EQUIPMENT'}
                />
                {/* Equipment is never used up, so "left" means nothing for it. */}
                {p.remaining && category !== 'EQUIPMENT' ? (
                  <InfoRow
                    label="Left in the lot"
                    value={`${formatBalance(Math.max(0, Number(p.remaining.lot)))} ${humanise(p.item.unit).toLowerCase()}`}
                    last
                  />
                ) : null}
              </ListCard>
            </>
          ) : null}

          <Timeline
            title="Moves"
            empty="Never moved: still in the warehouse it was bought into."
            rows={p.movements.map((m) => ({
              id: m.id,
              icon: m.house ? 'arrow-right' : 'corner-up-left',
              title: movementTitle(m),
              meta: m.by,
              at: m.at,
            }))}
          />
          <Timeline
            title="Used"
            empty="Not used yet."
            rows={p.uses.map((u) => ({
              id: u.id,
              icon: 'droplet',
              title: usageTitle(u),
              meta: [u.treatment, u.batch_code, u.by, u.note].filter(Boolean).join(' · '),
              at: u.at,
            }))}
          />
        </>
      )}

      <View className="mt-8">
        <Button
          variant="secondary"
          label="Scan another code"
          block
          onPress={() => router.replace('/scan/lookup' as Href)}
        />
      </View>
    </Page>
  );
}

type TimelineRow = { id: string; icon: IconName; title: string; meta: string | null; at: string };

/** Newest first, one row per event: what happened, who, when. */
function Timeline({ title, empty, rows }: { title: string; empty: string; rows: TimelineRow[] }) {
  return (
    <>
      <SectionHead title={title} note={rows.length ? String(rows.length) : undefined} />
      <ListCard>
        {rows.length === 0 ? <Text className="p-4 font-body text-caption text-muted">{empty}</Text> : null}
        {rows.map((r, i) => (
          <View key={r.id}>
            {i ? <Divider /> : null}
            <View className="flex-row items-center gap-4 p-4">
              <RowIcon icon={r.icon} />
              <View className="flex-1">
                <Text className="font-body-medium text-body text-ink" numberOfLines={2}>
                  {r.title}
                </Text>
                <Text className="font-body text-caption text-muted">{stamp(r.at)}</Text>
                {r.meta ? (
                  <Text className="font-body text-caption text-muted" numberOfLines={2}>
                    {r.meta}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
        ))}
      </ListCard>
    </>
  );
}
