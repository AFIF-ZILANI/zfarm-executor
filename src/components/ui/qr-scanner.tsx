import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AppText } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { FormHeader } from '@/components/ui/form-screen';
import { Icon } from '@/components/ui/icon';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { classifyScan, markSent, newScanState, releaseScan } from '@/lib/scan';
import type { ScanResult, Settled } from '@/lib/scan';
import { buzz, primeFeedback, tick } from '@/lib/haptics';
import { frameSide, inFrame, type Detected } from '@/lib/scan-area';
import { createScanPump, type ScanPump } from '@/lib/scan-pump';

// expo-camera's zoom is a share of the phone's max zoom, which differs per phone (and iOS maps it
// differently from Android) -- so there's no true "2x" to ask for. The default lands around 2x on
// common phones, enough to read a 25 mm label from where the camera can focus; the operator steps it
// with -/+ and the choice is kept per phone.
const ZOOM_KEY = 'fms:scan-zoom';
const ZOOM_DEFAULT = 0.2;
const ZOOM_STEP = 0.05;
const ZOOM_MAX = 0.6;
const clampZoom = (z: number) => Math.round(Math.min(ZOOM_MAX, Math.max(0, z)) * 100) / 100;

// How long a read waits on the server before the banner says the connection is slow. Most answers
// land well inside this; past it, the operator needs to know the label was fine and it's the network.
const SLOW_MS = 2500;
// Codes with the server at once when scanning straight through (no Confirm card). Each is a lookup plus a
// write; one at a time, a fast operator outran the network and codes read meanwhile were thrown away.
const PARALLEL = 4;

/** The four corner marks of the square a code has to be inside. */
const EDGE = 4;
const CORNERS = [
  { top: 0, left: 0, borderTopWidth: EDGE, borderLeftWidth: EDGE, borderTopLeftRadius: Radius.card },
  { top: 0, right: 0, borderTopWidth: EDGE, borderRightWidth: EDGE, borderTopRightRadius: Radius.card },
  { bottom: 0, left: 0, borderBottomWidth: EDGE, borderLeftWidth: EDGE, borderBottomLeftRadius: Radius.card },
  { bottom: 0, right: 0, borderBottomWidth: EDGE, borderRightWidth: EDGE, borderBottomRightRadius: Radius.card },
];

const tail = (id: string) => `…${id.slice(-7)}`;

export type ScanRow = {
  id: string;
  /** Tail of the code, which is how the label is read. */
  label: string;
  state: 'ok' | 'error';
  message?: string;
};

/** Everything the scanner says that depends on what the scan is *for*. Defaults are Bind's wording. */
export type ScanLabels = {
  /** "3 linked" */
  done: string;
  /** Flash after a success: "Linked …a3f9" */
  flashOk: string;
  offlineTitle: string;
  offlineBody: string;
  /** Shown while the list is empty. */
  hint: string;
  /** Shown, steady, once there is nothing left to take; the camera stops reading. */
  full: string;
};

export const DEFAULT_LABELS: ScanLabels = {
  done: 'linked',
  flashOk: 'Linked',
  offlineTitle: 'Linking needs a connection.',
  offlineBody:
    "Each code is checked against the server as you scan, so this screen can't work offline. Everything else in the app can.",
  hint: 'Point the camera at a code. The camera stays open — scan the whole pallet without stopping.',
  full: 'All codes linked — this lot is complete',
};

/** A scanned unit waiting for the operator's Confirm or Cancel (manual mode). */
export type PendingCard = {
  title: string;
  subtitle?: string;
  details: { label: string; value: string }[];
  confirmLabel: string;
  busy?: boolean;
  /** Resolves like an auto scan; the scanner records the outcome (row, buzz, flash). */
  onConfirm: () => Promise<Settled>;
  onCancel: () => void;
};

type QrScannerProps = {
  open: boolean;
  onClose: () => void;
  /** Shown in the header so the operator can see what they're linking into. */
  context: string;
  /** Performs the bind. Resolves to ok, or a message plus whether rescanning
   *  the same label could still work. */
  onScan: (id: string) => Promise<ScanResult>;
  /** Wording for this action. Defaults to Bind's. */
  labels?: ScanLabels;
  /** While set, scanning is paused and the card replaces the result list. */
  pending?: PendingCard | null;
  /** Anything the screen needs to ask mid-scan (the counter sale's price sheet). While set, scanning is paused and
   *  this replaces the result list, like `pending` does. */
  overlay?: ReactNode;
  /** Rows for this session, newest first. Owned by the parent. */
  rows: ScanRow[];
  /** Emits one row per completed attempt; the parent prepends it. Passing a
   *  single row rather than the whole array means this component never needs
   *  to read the current list, so no ref-during-render. */
  onScanned: (row: ScanRow) => void;
  /** Blocks scanning — this screen deliberately requires a connection. */
  offline?: boolean;
  /** How many more this target can take. At 0 the camera stops reading codes; null/undefined = no limit. */
  remaining?: number | null;
  /** Send several codes to the server at once. Only for auto mode: a held code (Confirm card) must be
   *  the only one in flight, so manual mode stays one at a time. */
  parallel?: boolean;
};

/**
 * Continuous QR scanning against one target. The camera stays open and the
 * operator works through a pallet without returning to a form between codes —
 * the whole point of the screen. docs/layout/18-link-items.md.
 */
export function QrScanner({
  open,
  onClose,
  context,
  onScan,
  rows,
  onScanned,
  offline,
  remaining = null,
  labels = DEFAULT_LABELS,
  pending = null,
  overlay = null,
  parallel = false,
}: QrScannerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [flash, setFlash] = useState<null | { state: 'ok' | 'warn' | 'error'; text: string }>(null);
  // A code the camera has read and the server hasn't answered for yet.
  const [checking, setChecking] = useState<null | { label: string; slow: boolean }>(null);

  // Session state is a ref, not React state: onBarcodeScanned fires many times
  // a second and every one of them must see the latest set, not a value closed
  // over from the last render.
  const session = useRef(newScanState());
  // Codes queued or with the server. Created once per scanner (its key changes on a new session); the
  // limit is read when each code starts, so switching manual/auto takes effect for the next one.
  const pump = useRef<ScanPump | null>(null);
  const runCode = useRef<(id: string) => Promise<boolean>>(async () => false);
  const limit = useRef(parallel ? PARALLEL : 1);
  // The code behind the card, and a guard so a fast double-tap on Confirm sends one write.
  const heldId = useRef<string | null>(null);
  const confirming = useRef(false);
  // The camera view's size, to place the square in it; and when the "move it inside" nudge last showed.
  const view = useRef({ width: 0, height: 0 });
  const [side, setSide] = useState(frameSide({ width: 0, height: 0 }));
  const lastNudgeAt = useRef(0);
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);
  // Off each time the scanner opens -- a torch left on drains the battery between pallets.
  const [torch, setTorch] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setTorch(false);
  }

  useEffect(() => {
    if (!open) return;
    AsyncStorage.getItem(ZOOM_KEY)
      .then((saved) => {
        const z = saved === null ? NaN : Number(saved);
        if (Number.isFinite(z)) setZoom(clampZoom(z));
      })
      .catch(() => {});
  }, [open]);

  const stepZoom = (delta: number) => {
    const next = clampZoom(zoom + delta);
    setZoom(next);
    AsyncStorage.setItem(ZOOM_KEY, String(next)).catch(() => {});
  };

  // Load the sounds before the first scan so the first beep isn't the one that gets dropped.
  useEffect(() => {
    if (open) primeFeedback();
  }, [open]);

  const show = useCallback((state: 'ok' | 'warn' | 'error', text: string) => {
    setFlash({ state, text });
    setTimeout(() => setFlash(null), 1400);
  }, []);

  // One place for what an attempt looked like, whether it was auto or confirmed by hand.
  const settle = useCallback(
    (id: string, result: Settled) => {
      const label = result.label ?? tail(id);

      if (!result.ok) {
        // The hook's "already done" answer is a nudge, not a failure: no row.
        if (result.duplicate) {
          buzz('warning');
          show('warn', `Already ${labels.done} in this session`);
          return;
        }
        // Released only when another attempt could plausibly work — a lost
        // connection, say. A settled rejection (already bound, unknown code)
        // stays marked, so the label can sit in frame without re-POSTing and
        // re-buzzing every cooldown.
        if (result.retryable) releaseScan(session.current, id);
        buzz('error');
        show('error', result.message);
        onScanned({ id, label, state: 'error', message: result.message });
        return;
      }

      // Still in frame after Confirm: keep it quiet until the normal cooldown.
      markSent(session.current, id);
      session.current.lastSeenAt.set(id, Date.now());
      buzz('success');
      show('ok', `${labels.flashOk} ${label}`);
      onScanned({ id, label, state: 'ok' });
    },
    [labels, onScanned, show],
  );

  const confirm = async (card: PendingCard) => {
    const id = heldId.current;
    if (confirming.current || !id) return;
    confirming.current = true;
    try {
      settle(id, await card.onConfirm());
    } finally {
      confirming.current = false;
      heldId.current = null;
    }
  };

  const cancel = (card: PendingCard) => {
    // Cooling down, not seen: rescannable later, but not instantly with the bottle still in frame.
    if (heldId.current) session.current.lastSeenAt.set(heldId.current, Date.now());
    heldId.current = null;
    card.onCancel();
  };

  // One code end to end: banner, server, outcome. True when it took a slot of `remaining`.
  const run = async (id: string) => {
    const label = tail(id);
    setChecking({ label, slow: false });
    const slowTimer = setTimeout(() => setChecking({ label, slow: true }), SLOW_MS);
    try {
      const result = await onScan(id);
      if ('held' in result) {
        // Waiting on Confirm/Cancel. Release the code so a cancelled one can be rescanned.
        heldId.current = id;
        releaseScan(session.current, id);
        return false;
      }
      settle(id, result);
      return result.ok;
    } finally {
      clearTimeout(slowTimer);
      if (pumpOf().busy() <= 1) setChecking(null);
    }
  };
  // The pump outlives renders; hand it the latest run (fresh onScan/settle) and limit after each one.
  useEffect(() => {
    runCode.current = run;
    limit.current = parallel ? PARALLEL : 1;
  });

  const pumpOf = useCallback(
    () =>
      (pump.current ??= createScanPump({
        limit: () => limit.current,
        run: (id) => runCode.current(id),
      })),
    [],
  );

  // The server's "N left" lags our own writes until its refetch lands; the pump counts what it has sent.
  useEffect(() => {
    pumpOf().setRemaining(remaining);
  }, [remaining, pumpOf]);

  // Closing the scanner drops codes that were read but not yet sent.
  useEffect(() => {
    if (!open) pump.current?.clear();
  }, [open]);

  const handle = useCallback(
    async (payload: string) => {
      // A full target takes no more. The camera stops reading at 0 too; this covers the frames
      // already on their way when the last code landed.
      if (offline || pending || overlay || pumpOf().room() === 0) return;
      // Manual mode: a code waiting on the server may come back held for Confirm; don't read past it.
      if (limit.current === 1 && pumpOf().busy() > 0) return;

      const outcome = classifyScan(session.current, payload, Date.now());

      // Still in frame. Silent, and no buzz: onBarcodeScanned fires many times
      // a second, so reporting this would vibrate continuously and make the
      // screen unusable. This is the guard that makes the rest safe to report.
      if (outcome.kind === 'cooldown') return;

      // Presented again after the cooldown, so the operator meant to scan it.
      // Tell them it's already done rather than looking like nothing happened.
      // No new row — the code is already in the list from when it worked.
      if (outcome.kind === 'duplicate') {
        buzz('warning');
        show('warn', `Already ${labels.done} in this session`);
        return;
      }

      if (outcome.kind === 'invalid') {
        buzz('error');
        show('error', 'Not a ZeroD stock code');
        return;
      }

      markSent(session.current, outcome.id);
      tick();
      pumpOf().push(outcome.id);
    },
    [offline, pending, overlay, labels, show, pumpOf],
  );

  // Only a code sitting inside the square counts. One outside it is ignored, with a nudge every
  // couple of seconds so a held-up code that isn't being read doesn't look like a dead camera.
  const onDetected = useCallback(
    (result: Detected & { data: string }) => {
      if (!inFrame(result, view.current)) {
        const now = Date.now();
        if (now - lastNudgeAt.current > 2500) {
          lastNudgeAt.current = now;
          show('warn', 'Move the code inside the square');
        }
        return;
      }
      void handle(result.data);
    },
    [handle, show],
  );

  const linked = rows.filter((r) => r.state === 'ok').length;
  // Reached the target. Stop reading rather than refuse each frame: the last label is usually still
  // in view, and an error buzz right after its success reads as if that one failed.
  const full = remaining !== null && remaining <= 0;
  // A code already with the server counts as taken: don't keep reading once the last slot is in flight.
  const frameColor = flash ? flashColor(flash, theme) : checking ? theme.info : full ? theme.primary : '#FFFFFF';

  return (
    <Modal
      visible={open}
      animationType="slide"
      onRequestClose={onClose}
      // Both, so the blue header and the panel reach the real edges of the screen.
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* Edge to edge, Android no longer lifts the window for the keyboard: this keeps the price box above it. */}
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <FormHeader
          title={context}
          subtitle={`${linked} ${labels.done}${remaining !== null ? ` · ${remaining} left` : ''}`}
          leading="close"
          leadingLabel="Stop scanning"
          onLeave={onClose}
        />

        <View
          style={styles.viewport}
          onLayout={(e) => {
            view.current = e.nativeEvent.layout;
            setSide(frameSide(e.nativeEvent.layout));
          }}
        >
          {offline ? (
            <Blocked
              icon="wifi-off"
              title={labels.offlineTitle}
              body={labels.offlineBody}
            />
          ) : !permission ? (
            <Blocked icon="camera" title="Starting the camera…" />
          ) : !permission.granted ? (
            <Blocked
              icon="camera-off"
              title="Camera access is off."
              body="ZeroD Farms needs the camera to read the code printed on each unit."
              action={{ label: 'Allow camera', onPress: () => void requestPermission() }}
            />
          ) : (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                zoom={zoom}
                enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={full ? undefined : onDetected}
              />
              <View style={styles.reticle} pointerEvents="none">
                <View style={{ width: side, height: side }}>
                  {CORNERS.map((corner, i) => (
                    <View key={i} style={[styles.corner, corner, { borderColor: frameColor }]} />
                  ))}
                </View>
              </View>
              <View style={styles.zoom}>
                <Pressable
                  onPress={() => setTorch((t) => !t)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: torch }}
                  accessibilityLabel="Torch"
                  style={[styles.zoomButton, torch && { backgroundColor: theme.warning }]}
                >
                  <Icon name={torch ? 'zap' : 'zap-off'} size={24} color={torch ? 'onPrimary' : 'onHero'} />
                </Pressable>
                <Pressable
                  onPress={() => stepZoom(-ZOOM_STEP)}
                  disabled={zoom <= 0}
                  accessibilityRole="button"
                  accessibilityLabel="Zoom out"
                  style={[styles.zoomButton, zoom <= 0 && styles.zoomDisabled]}
                >
                  <Icon name="zoom-out" size={24} color="onHero" />
                </Pressable>
                <Pressable
                  onPress={() => stepZoom(ZOOM_STEP)}
                  disabled={zoom >= ZOOM_MAX}
                  accessibilityRole="button"
                  accessibilityLabel="Zoom in"
                  style={[styles.zoomButton, zoom >= ZOOM_MAX && styles.zoomDisabled]}
                >
                  <Icon name="zoom-in" size={24} color="onHero" />
                </Pressable>
              </View>
            </>
          )}

          {flash ? (
            <View
              style={[
                styles.flash,
                { backgroundColor: flashColor(flash, theme) },
              ]}
            >
              <Icon
                name={flash.state === 'ok' ? 'check' : flash.state === 'warn' ? 'rotate-cw' : 'alert-circle'}
                size={20}
                color="onPrimary"
              />
              <AppText variant="label" color="onPrimary" style={styles.flex} numberOfLines={2}>
                {flash.text}
              </AppText>
            </View>
          ) : checking ? (
            <View
              style={[styles.flash, { backgroundColor: checking.slow ? theme.warning : theme.info }]}
              accessibilityLiveRegion="polite"
            >
              <ActivityIndicator color={theme.onPrimary} />
              <AppText variant="label" color="onPrimary" style={styles.flex} numberOfLines={2}>
                {checking.slow
                  ? `Read ${checking.label} — slow connection, still waiting for the server`
                  : `Read ${checking.label} — checking…`}
              </AppText>
            </View>
          ) : full ? (
            <View style={[styles.flash, { backgroundColor: theme.primary }]} accessibilityLiveRegion="polite">
              <Icon name="check-circle" size={20} color="onPrimary" />
              <AppText variant="label" color="onPrimary" style={styles.flex} numberOfLines={2}>
                {labels.full}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={[styles.panel, { backgroundColor: theme.surface, paddingBottom: insets.bottom + Spacing.md }]}>
          {linked > 0 && !pending && !overlay ? (
            <View style={styles.panelHead}>
              <AppText variant="eyebrow" color="muted">
                This session
              </AppText>
              <AppText variant="figure" color="success">
                {linked}
              </AppText>
            </View>
          ) : null}

          {pending ? (
            <View style={styles.pending}>
              <AppText variant="h2">{pending.title}</AppText>
              {pending.subtitle ? (
                <AppText variant="data" color="muted">
                  {pending.subtitle}
                </AppText>
              ) : null}
              {pending.details.map((d) => (
                <View key={d.label} style={styles.detail}>
                  <AppText variant="label" color="muted" style={styles.detailLabel}>
                    {d.label}
                  </AppText>
                  <AppText variant="body" style={styles.flex}>
                    {d.value}
                  </AppText>
                </View>
              ))}
              <View style={styles.confirm}>
                <Button label={pending.confirmLabel} onPress={() => void confirm(pending)} loading={pending.busy} />
              </View>
              <Button variant="ghost" label="Cancel" onPress={() => cancel(pending)} disabled={pending.busy} block />
            </View>
          ) : overlay ? (
            <View style={styles.pending}>{overlay}</View>
          ) : (
            <>
              {rows.length === 0 ? (
                <AppText variant="caption" color="muted">
                  {labels.hint}
                </AppText>
              ) : (
                <ScrollView style={styles.rows} keyboardShouldPersistTaps="handled">
                  {rows.map((row, i) => (
                    <View key={`${row.id}-${i}`} style={styles.row}>
                      <Icon
                        name={row.state === 'ok' ? 'check-circle' : 'alert-circle'}
                        size={16}
                        color={row.state === 'ok' ? 'success' : 'critical'}
                      />
                      <AppText variant="data" color={row.state === 'ok' ? 'ink' : 'muted'}>
                        {row.label}
                      </AppText>
                      {row.message ? (
                        <AppText variant="caption" color="critical" style={styles.flex} numberOfLines={1}>
                          {row.message}
                        </AppText>
                      ) : null}
                    </View>
                  ))}
                </ScrollView>
              )}

              <View style={styles.done}>
                <Button label="Done" onPress={onClose} />
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function flashColor(
  flash: { state: 'ok' | 'warn' | 'error' },
  theme: ReturnType<typeof useTheme>,
) {
  if (flash.state === 'ok') return theme.primary;
  // A duplicate is "you already did that", not bad news — amber, per the
  // status vocabulary in docs/design.md §2.4.
  return flash.state === 'warn' ? theme.warning : theme.critical;
}

function Blocked({
  icon,
  title,
  body,
  action,
}: {
  icon: 'wifi-off' | 'camera' | 'camera-off';
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.blocked}>
      <Icon name={icon} size={32} color="onHero" />
      <AppText variant="h2" color="onHero" style={styles.centre}>
        {title}
      </AppText>
      {body ? (
        <AppText variant="body" style={[styles.onDarkMuted, styles.centre]}>
          {body}
        </AppText>
      ) : null}
      {action ? (
        <View style={styles.blockedAction}>
          <Button label={action.label} onPress={action.onPress} block={false} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  flex: { flex: 1 },
  centre: { textAlign: 'center' },
  onDarkMuted: { color: 'rgba(255,255,255,0.72)' },
  // Runs under the round corners of the header and the panel by the same amount, so its middle, where codes are
  // read, stays the middle of what is seen.
  viewport: { flex: 1, overflow: 'hidden', marginVertical: -Radius.sheet },
  reticle: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: { position: 'absolute', width: 48, height: 48 },
  // Torch and zoom, in a row at the top right: above the square, and clear of the flash banner at the bottom.
  zoom: { position: 'absolute', top: Radius.sheet + Spacing.md, right: Spacing.md, flexDirection: 'row', gap: Spacing.sm },
  zoomButton: {
    width: 48,
    height: 48,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    // Glass without the blur: a live camera picture can't be blurred.
    backgroundColor: 'rgba(12,24,42,0.56)',
  },
  zoomDisabled: { opacity: 0.4 },
  flash: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    bottom: Radius.sheet + Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.card,
  },
  blocked: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.xxl,
  },
  blockedAction: { marginTop: Spacing.sm },
  panel: {
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    padding: Spacing.xl,
    gap: Spacing.md,
    maxHeight: '60%',
  },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rows: { maxHeight: 132 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs },
  done: { marginTop: Spacing.xs },
  pending: { gap: Spacing.sm },
  confirm: { marginTop: Spacing.sm },
  detail: { flexDirection: 'row', gap: Spacing.sm },
  detailLabel: { width: 72 },
});
