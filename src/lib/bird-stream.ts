import { NativeModules } from 'react-native';
import type { MediaStream } from 'react-native-webrtc';

import type { LaptopState } from '@/lib/bird-count';

/** The laptop speaks twice a second; this long without a word means the connection is gone. */
const SILENCE_MS = 4000;
const CONNECT_MS = 12000;

export type BirdStream = {
  stream: MediaStream;
  start: () => void;
  stop: (adjustment: number) => void;
  close: () => void;
};

/** WebRTC is native code Expo Go doesn't have, and the library throws on import without it. Asks for the native
 *  part itself: Expo Go doesn't always call itself Expo Go in Constants.executionEnvironment. */
export function loadWebRTC(): typeof import('react-native-webrtc') | null {
  if (!NativeModules.WebRTCModule) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('react-native-webrtc');
}

export const NEEDS_INSTALLED_APP = "Counting doesn't work in Expo Go. Open the installed ZFarm app instead.";

/** Sends the back camera to the laptop over the local Wi-Fi. Resolves once the laptop has answered. */
export async function connectToLaptop(
  { host, code }: { host: string; code: string },
  on: { state: (s: LaptopState) => void; lost: () => void },
): Promise<BirdStream> {
  const rtc = loadWebRTC();
  if (!rtc) throw new Error(NEEDS_INSTALLED_APP);

  const stream = await rtc.mediaDevices
    .getUserMedia({ audio: false, video: { facingMode: 'environment', width: 1280, height: 720, frameRate: 30 } })
    .catch(() => {
      throw new Error("Couldn't open the camera. Check that ZFarm is allowed to use it.");
    });
  // No iceServers: phone and laptop find each other on the Wi-Fi, with no internet.
  const pc = new rtc.RTCPeerConnection({ iceServers: [] });
  const channel = pc.createDataChannel('count');
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    pc.close();
    stream.getTracks().forEach((t) => t.stop());
    stream.release();
  };

  try {
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    await pc.setLocalDescription(await pc.createOffer());
    // The laptop takes one complete offer, so wait for this phone's addresses to be in it.
    for (let i = 0; i < 30 && pc.iceGatheringState !== 'complete'; i++) await new Promise((r) => setTimeout(r, 100));

    const abort = new AbortController();
    const giveUp = setTimeout(() => abort.abort(), CONNECT_MS);
    let res: Response;
    try {
      res = await fetch(`http://${host}/offer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, sdp: pc.localDescription?.sdp }),
        signal: abort.signal,
      });
    } catch {
      throw new Error("Can't reach the laptop. Check that the counting program is running and both are on the same Wi-Fi.");
    } finally {
      clearTimeout(giveUp);
    }
    if (res.status === 403) throw new Error('The laptop did not accept this code. Scan the code on the laptop again.');
    if (!res.ok) throw new Error('The laptop could not start the video. Try again.');

    let heardAt = Date.now() + CONNECT_MS - SILENCE_MS; // the first word may take longer
    channel.addEventListener('message', (e) => {
      if (closed) return;
      heardAt = Date.now();
      on.state(JSON.parse(String(e.data)) as LaptopState);
    });
    await pc.setRemoteDescription(await res.json());
    timer = setInterval(() => {
      if (Date.now() - heardAt < SILENCE_MS) return;
      close();
      on.lost();
    }, 500);
  } catch (e) {
    close();
    throw e;
  }

  const send = (message: object) => {
    if (channel.readyState === 'open') channel.send(JSON.stringify(message));
  };
  return {
    stream,
    start: () => send({ cmd: 'start' }),
    stop: (adjustment) => send({ cmd: 'stop', adjustment }),
    close,
  };
}
