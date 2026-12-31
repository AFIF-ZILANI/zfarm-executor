import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

import { SheetModal } from '@/components/price-sheet';
import { Button } from '@/components/ui/button';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { answer, askState, onAskChange } from '@/lib/ask';

/** Draws whatever ask() was called with. Mounted once, in the root layout. */
export function AskHost() {
  const { question, open } = useSyncExternalStore(onAskChange, askState);
  const actions = question?.buttons.filter((b) => b.style !== 'cancel') ?? [];
  const cancel = question?.buttons.find((b) => b.style === 'cancel');

  return (
    <SheetModal visible={open} onClose={() => answer(cancel)}>
      <View style={styles.sheet}>
        <View style={styles.words}>
          <AppText variant="h2">{question?.title}</AppText>
          {question?.message ? (
            <AppText variant="body" color="muted">
              {question.message}
            </AppText>
          ) : null}
        </View>
        {question?.content}
        <View style={styles.actions}>
          {actions.map((b) => (
            <Button
              key={b.text}
              label={b.text}
              variant={b.style === 'destructive' ? 'destructive' : 'primary'}
              onPress={() => answer(b)}
            />
          ))}
          {cancel ? <Button label={cancel.text} variant="ghost" onPress={() => answer(cancel)} block /> : null}
        </View>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: Spacing.xxl },
  words: { gap: Spacing.xs },
  actions: { gap: Spacing.sm },
});
