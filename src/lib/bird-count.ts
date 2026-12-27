/** Pure rules for Count birds: the laptop's address, and what a count leaves in the history. The laptop
 *  program is https://github.com/AFIF-ZILANI/bird-counter-server; the camera link is in lib/bird-stream.ts. */

/** What the laptop sends twice a second while the phone is connected. */
export type LaptopState = {
  counting: boolean;
  /** The line birds must cross has been drawn on the laptop. */
  line: boolean;
  total: number;
  reliable: boolean;
};

export type BirdCount = {
  /** When it started, ISO. Also its id: one phone runs one count at a time. */
  startedAt: string;
  endedAt: string | null;
  /** What the camera counted. The hand correction is kept apart so the camera's own number is never lost. */
  counted: number;
  adjustment: number;
  /** False once the picture stopped or the connection dropped: birds may have crossed unseen. */
  reliable: boolean;
};

const KEEP = 200;

export const birdTotal = (c: Pick<BirdCount, 'counted' | 'adjustment'>) => Math.max(0, c.counted + c.adjustment);

/** "192.168.0.5:8765/ab12cd34", from the QR code or typed. Null when it isn't the laptop's code. */
export function parseLaptop(text: string): { host: string; code: string } | null {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3}:\d{2,5})\/([0-9a-f]{8})$/.exec(text.trim().toLowerCase());
  return m ? { host: m[1], code: m[2] } : null;
}

/** The open count after a message from the laptop. */
export function applyLaptop(open: BirdCount | null, state: LaptopState, now: string): BirdCount | null {
  if (state.counting) {
    const count = open ?? { startedAt: now, endedAt: null, counted: 0, adjustment: 0, reliable: true };
    return { ...count, counted: state.total, reliable: count.reliable && state.reliable };
  }
  return open && { ...open, counted: state.total, reliable: open.reliable && state.reliable, endedAt: now };
}

/** The connection dropped mid-count: keep the number, but say it can't be trusted. */
export const loseCount = (open: BirdCount, now: string): BirdCount => ({ ...open, endedAt: now, reliable: false });

/** Newest first; the same count saved again replaces itself. */
export function saveCount(history: BirdCount[], count: BirdCount): BirdCount[] {
  return [count, ...history.filter((c) => c.startedAt !== count.startedAt)].slice(0, KEEP);
}

const isCount = (c: unknown): c is BirdCount => {
  const v = c as BirdCount | null;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.startedAt === 'string' &&
    Number.isFinite(v.counted) &&
    Number.isFinite(v.adjustment) &&
    typeof v.reliable === 'boolean'
  );
};

/** Saved history as read when the app opens. A count still open then was cut off by the app closing. */
export function parseHistory(raw: string | null): BirdCount[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(isCount).map((c) => (c.endedAt ? c : { ...c, reliable: false }));
  } catch {
    return [];
  }
}
