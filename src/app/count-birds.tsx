import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Header } from '@/components/ui/header';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  applyLaptop,
  birdTotal,
  loseCount,
  parseHistory,
  parseLaptop,
  saveCount,
  type BirdCount,
  type LaptopState,
} from '@/lib/bird-count';
import { connectToLaptop, loadWebRTC, NEEDS_INSTALLED_APP, type BirdStream } from '@/lib/bird-stream';
import { formatTime } from '@/lib/format';
import { goBack } from '@/lib/nav';
import { useSession } from '@/lib/session';

const HISTORY_KEY = 'fms:bird-counts';
const LAPTOP_KEY = 'fms:bird-laptop';

const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** Counts birds with the phone as the camera and the laptop doing the counting. Its history stays on this
 *  phone; it is not tied to a house, a batch or a vaccine. */
export default function CountBirdsScreen() {
  const { signedIn } = useSession();
  const [history, setHistory] = useState<BirdCount[] | null>(null);
  const [laptop, setLaptop] = useState('');
  const [finding, setFinding] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [link, setLink] = useState<BirdStream | null>(null);
  const [state, setState] = useState<LaptopState | null>(null);
  const [count, setCount] = useState<BirdCount | null>(null);
  // The same values outside React: messages arrive between renders and each builds on the one before.
  const open = useRef<BirdCount | null>(null);
  const saved = useRef<BirdCount[]>([]);
  const live = useRef<BirdStream | null>(null);
  const gone = useRef(false);

  useEffect(() => {
    void Promise.all([AsyncStorage.getItem(HISTORY_KEY), AsyncStorage.getItem(LAPTOP_KEY)])
      .catch(() => [null, null])
      .then(([counts, address]) => {
        saved.current = parseHistory(counts);
        setHistory(saved.current);
        setLaptop(address ?? '');
      });
  }, []);

  const keep = useCallback((next: BirdCount) => {
    const before = open.current;
    open.current = next.endedAt ? null : next;
    setCount(next);
    // Written as it changes, not at the end, so a flat battery doesn't lose the count.
    if (before && JSON.stringify(before) === JSON.stringify(next)) return;
    saved.current = saveCount(saved.current, next);
    setHistory(saved.current);
    AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(saved.current)).catch(() =>
      Alert.alert("Couldn't save the count", 'Write the number down before closing this page.'),
    );
  }, []);

  const disconnect = useCallback(() => {
    if (open.current) keep(loseCount(open.current, new Date().toISOString()));
    live.current?.close();
    live.current = null;
    setLink(null);
    setState(null);
  }, [keep]);

  // Leaving the page turns the camera off, even if the connection is still being made.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      disconnect();
    };
  }, [disconnect]);

  const connect = async (address: string) => {
    const target = parseLaptop(address);
    if (!target || connecting) return;
    setConnecting(true);
    setCount(null);
    try {
      const next = await connectToLaptop(target, {
        state: (s) => {
          setState(s);
          const after = applyLaptop(open.current, s, new Date().toISOString());
          if (after) keep(after);
        },
        lost: () => {
          disconnect();
          Alert.alert('Connection lost', 'The laptop stopped answering. Any count in progress was saved and marked not reliable.');
        },
      });
      if (gone.current) return next.close();
      live.current = next;
      setLink(next);
      setLaptop(address);
      AsyncStorage.setItem(LAPTOP_KEY, address).catch(() => {});
    } catch (e) {
      if (!gone.current) Alert.alert("Couldn't connect", e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setConnecting(false);
    }
  };

  const leave = useCallback(() => {
    if (!open.current) return goBack();
    Alert.alert('Stop counting?', 'The count so far is saved, but marked not reliable. Use Stop counting to finish it properly.', [
      { text: 'Keep counting', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: goBack },
    ]);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  if (!signedIn) return null;
  const canStream = loadWebRTC() !== null;

  return (
    <Screen>
      <Header title="Count birds" leading="back" onLeadingPress={leave} />

      {link ? (
        <Streaming
          link={link}
          state={state}
          count={count}
          onAdjust={(by) => {
            const c = open.current;
            if (c && birdTotal(c) + by >= 0) keep({ ...c, adjustment: c.adjustment + by });
          }}
          onStop={() => link.stop(open.current?.adjustment ?? 0)}
          onDisconnect={disconnect}
        />
      ) : (
        <>
          <Card>
            <AppText variant="body" color="inkSoft">
              {canStream ? 'Start the counting program on the laptop, on the same Wi-Fi as this phone.' : NEEDS_INSTALLED_APP}
            </AppText>
            <View style={styles.buttons}>
              {parseLaptop(laptop) ? (
                <Button label="Connect to laptop" icon="video" onPress={() => void connect(laptop)} loading={connecting} disabled={!canStream} />
              ) : null}
              <Button
                variant={parseLaptop(laptop) ? 'secondary' : 'primary'}
                label="Scan the laptop's code"
                icon="maximize"
                onPress={() => setFinding(true)}
                disabled={connecting || !canStream}
                block
              />
            </View>
          </Card>
          <History counts={history} />
        </>
      )}

      {finding ? (
        <FindLaptop
          onClose={() => setFinding(false)}
          onFound={(address) => {
            setFinding(false);
            void connect(address);
          }}
        />
      ) : null}
    </Screen>
  );
}

function Streaming({
  link,
  state,
  count,
  onAdjust,
  onStop,
  onDisconnect,
}: {
  link: BirdStream;
  state: LaptopState | null;
  count: BirdCount | null;
  onAdjust: (by: number) => void;
  onStop: () => void;
  onDisconnect: () => void;
}) {
  useKeepAwake(); // the phone sits on a stand; a sleeping screen would stop the camera
  const theme = useTheme();
  const [Picture] = useState(() => loadWebRTC()?.RTCView);
  const counting = !!state?.counting;

  const status = !state
    ? 'Starting the video…'
    : counting
      ? 'Counting'
      : !state.line
        ? 'Draw the line on the laptop first'
        : count
          ? 'Finished and saved'
          : 'Ready to count';

  return (
    <>
      <View style={[styles.picture, { backgroundColor: theme.surfaceAlt }]}>
        {Picture ? <Picture streamURL={link.stream.toURL()} objectFit="contain" style={styles.flex} /> : null}
      </View>

      <Card style={styles.card}>
        <AppText variant="bodyStrong" accessibilityLiveRegion="polite">
          {status}
        </AppText>
        {count ? (
          <AppText style={styles.total} variant="hero" accessibilityLabel={`${birdTotal(count)} birds`}>
            {birdTotal(count)}
          </AppText>
        ) : null}

        <View style={styles.buttons}>
          {counting ? (
            <>
              <View style={styles.pair}>
                <View style={styles.flex}>
                  <Button variant="secondary" label="−1 bird" onPress={() => onAdjust(-1)} block />
                </View>
                <View style={styles.flex}>
                  <Button variant="secondary" label="+1 bird" onPress={() => onAdjust(1)} block />
                </View>
              </View>
              <Button variant="destructive" label="Stop counting" onPress={onStop} />
            </>
          ) : (
            <>
              <Button label="Start counting" onPress={link.start} disabled={!state?.line} />
              <Button variant="secondary" label="Disconnect" onPress={onDisconnect} block />
            </>
          )}
        </View>
        {/* Below the buttons, so a message appearing mid-count never moves a button from under a thumb. */}
        {count && count.adjustment !== 0 ? (
          <AppText variant="caption" color="muted" style={styles.note}>
            Camera {count.counted}, corrected by {count.adjustment > 0 ? '+' : ''}
            {count.adjustment}
          </AppText>
        ) : null}
        {count && !count.reliable ? <NotReliable /> : null}
      </Card>
    </>
  );
}

function NotReliable() {
  return (
    <View style={styles.warn}>
      <Icon name="alert-circle" size={20} color="critical" />
      <AppText variant="caption" color="critical" style={styles.flex}>
        Not reliable: the video stopped, so birds may have been missed.
      </AppText>
    </View>
  );
}

function History({ counts }: { counts: BirdCount[] | null }) {
  const theme = useTheme();
  if (!counts) return null;
  return (
    <Card rows eyebrow="History" note={counts.length ? String(counts.length) : undefined} style={styles.card}>
      {counts.length === 0 ? (
        <EmptyState compact icon="list" tint="surfaceAlt" title="No counts yet." body="Each count is kept here with its date and time." />
      ) : (
        counts.map((c) => (
          <View key={c.startedAt} style={[styles.row, { borderTopColor: theme.line }]}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{dayOf(c.startedAt)}</AppText>
              <AppText variant="caption" color="muted">
                {formatTime(c.startedAt)}
                {c.endedAt ? ` to ${formatTime(c.endedAt)}` : ', not finished'}
                {c.adjustment ? ` · corrected by ${c.adjustment > 0 ? '+' : ''}${c.adjustment}` : ''}
              </AppText>
              {c.reliable ? null : (
                <AppText variant="caption" color="critical">
                  Not reliable
                </AppText>
              )}
            </View>
            <AppText variant="figure">{birdTotal(c)}</AppText>
          </View>
        ))
      )}
    </Card>
  );
}

/** Reads the laptop's QR code, or takes the same text typed in. */
function FindLaptop({ onClose, onFound }: { onClose: () => void; onFound: (address: string) => void }) {
  const theme = useTheme();
  const [permission, ask] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState(false);
  const done = useRef(false);

  const take = (text: string) => {
    if (done.current) return;
    if (!parseLaptop(text)) return setWrong(true);
    done.current = true; // the camera reads the same code many times a second
    onFound(text.trim());
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.find, { backgroundColor: theme.ground }]}>
        <Header title="Find the laptop" leading="close" onLeadingPress={onClose} />
        {/* Above the camera: the keyboard covers the lower half, and a field there can't be seen. */}
        <TextField
          label="Point the camera at the code on the laptop, or type it"
          value={typed}
          onChangeText={(t) => {
            setTyped(t);
            setWrong(false);
          }}
          placeholder="192.168.0.5:8765/ab12cd34"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => take(typed)}
          error={wrong ? "That isn't the laptop's code. Check it and try again." : undefined}
        />
        <Button label="Connect" onPress={() => take(typed)} disabled={!typed.trim()} />
        <View style={[styles.scanner, { backgroundColor: theme.surfaceAlt }]}>
          {permission?.granted ? (
            <CameraView
              style={styles.flex}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={(r) => take(r.data)}
            />
          ) : permission ? (
            <EmptyState
              compact
              icon="camera-off"
              tint="surfaceAlt"
              title="Camera access is off."
              action={{ label: 'Allow camera', onPress: () => void ask() }}
            />
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { marginTop: Spacing.md },
  buttons: { gap: Spacing.md, marginTop: Spacing.md },
  pair: { flexDirection: 'row', gap: Spacing.md },
  picture: { height: 320, borderRadius: Radius.card, overflow: 'hidden' },
  total: { fontSize: 88, lineHeight: 100 },
  note: { marginTop: Spacing.md },
  warn: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
  },
  find: { flex: 1, paddingHorizontal: Spacing.xl, paddingBottom: Spacing.xl, gap: Spacing.md },
  scanner: { flex: 1, borderRadius: Radius.card, overflow: 'hidden', justifyContent: 'center' },
});
