import type { IconName } from '../components/ui/icon';
import type { AppNotification, NotificationKind } from './types';

type Look = { icon: IconName; tone?: 'success' | 'critical' };

/** One icon per kind, so a person can tell tasks from points from pay at a glance. Colour only for money that
 *  arrived or didn't. */
const LOOK: Record<NotificationKind, Look> = {
  TASK_ASSIGNED: { icon: 'check-square' },
  POINTS_GIVEN: { icon: 'award' },
  POINTS_VOIDED: { icon: 'rotate-ccw' },
  PAYSLIP_READY: { icon: 'file-text' },
  PAYOUT_CONFIRMED: { icon: 'check-circle', tone: 'success' },
  PAYOUT_FAILED: { icon: 'alert-circle', tone: 'critical' },
  BONUS_GRANTED: { icon: 'gift' },
  PASSWORD_CHANGED: { icon: 'lock' },
  PASSWORD_RESET: { icon: 'key' },
};

export const notificationLook = (kind: NotificationKind): Look => LOOK[kind] ?? { icon: 'bell' };

/** Where tapping a notification goes. Pay and points all live on My performance; the account ones have no
 *  screen of their own. Null means there is nowhere to go, so the tap only marks it read. */
export function notificationHref(n: Pick<AppNotification, 'kind' | 'related_id'>): string | null {
  switch (n.kind) {
    case 'TASK_ASSIGNED':
      return n.related_id ? `/tasks/${n.related_id}` : null;
    case 'POINTS_GIVEN':
    case 'POINTS_VOIDED':
    case 'PAYSLIP_READY':
    case 'PAYOUT_CONFIRMED':
    case 'PAYOUT_FAILED':
    case 'BONUS_GRANTED':
      return '/performance';
    default:
      return null;
  }
}

export type NotificationGroup = { title: 'Today' | 'Earlier'; items: AppNotification[] };

/** Splits newest-first notifications into Today (the phone's calendar day) and Earlier, dropping empty groups. */
export function groupNotifications(items: AppNotification[], now: Date): NotificationGroup[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const today: AppNotification[] = [];
  const earlier: AppNotification[] = [];
  for (const n of items) {
    const at = new Date(n.created_at).getTime();
    // An unreadable date goes to Earlier rather than vanishing.
    (at >= startOfToday ? today : earlier).push(n);
  }
  return [
    { title: 'Today' as const, items: today },
    { title: 'Earlier' as const, items: earlier },
  ].filter((g) => g.items.length > 0);
}

export const unreadCount = (items: AppNotification[]): number => items.filter((n) => !n.read_at).length;
