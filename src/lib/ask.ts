import type { ReactNode } from 'react';

export type AskButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
export type Question = { title: string; message?: string; buttons: AskButton[]; content?: ReactNode };

type State = { question: Question | null; open: boolean };

let state: State = { question: null, open: false };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

/**
 * Ask or tell something in the app's own sheet (components/ui/ask-host.tsx) instead of the phone's pop-up, which
 * ignores the app's colours and theme. Takes what Alert.alert takes, plus `content`, drawn between the words and
 * the buttons (e.g. what a move changes). No buttons: just "OK".
 */
export function ask(title: string, message?: string, buttons: AskButton[] = [{ text: 'OK' }], content?: ReactNode) {
  set({ question: { title, message, buttons, content }, open: true });
}

/** Closes first, so a second tap while it slides away can't answer twice, then does what the button says. */
export function answer(button?: AskButton) {
  if (!state.open) return;
  // The question stays until the next one: the sheet would go blank while it slides away.
  set({ ...state, open: false });
  button?.onPress?.();
}

export const askState = () => state;
export const onAskChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
