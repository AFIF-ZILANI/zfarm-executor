import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, TextInput, View, StyleSheet, type TextInputProps } from 'react-native';

import { AppText } from '@/components/ui/text';
import { useErrorField } from '@/components/ui/field-error';
import { Icon } from '@/components/ui/icon';
import { FontFamily, Radius, Size, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type TextFieldRef = ComponentRef<typeof TextInput>;

type TextFieldProps = TextInputProps & {
  label: string;
  /** Required fields carry no asterisk — the disabled submit bar and the
   *  inline error carry that information. docs/layout/README.md. */
  error?: string;
  helper?: string;
  /** The label is carried by the screen around the field (a card title, a button beside it): skip the
   *  eyebrow above the input, and give screen readers the label instead. */
  hideLabel?: boolean;
  /** React 19 passes ref as a prop: lets a form move focus to the next field. */
  ref?: Ref<TextFieldRef>;
};

/** Free text is reserved for reason/note/cause/description — every other
 *  field is a picker. docs/design.md §7. */
export function TextField({
  label,
  error,
  helper,
  hideLabel,
  multiline,
  style,
  secureTextEntry,
  ...rest
}: TextFieldProps) {
  const theme = useTheme();
  const wrap = useErrorField(error);
  const [focused, setFocused] = useState(false);
  // A password field gets a show/hide eye; it starts hidden.
  const [revealed, setRevealed] = useState(false);

  const borderColor = error ? theme.critical : focused ? theme.primary : theme.line;

  return (
    <View ref={wrap} style={styles.wrap}>
      {hideLabel ? null : (
        <AppText variant="eyebrow" color="muted">
          {label}
        </AppText>
      )}

      <View>
        <TextInput
          multiline={multiline}
          accessibilityLabel={hideLabel ? label : undefined}
          placeholderTextColor={theme.muted}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          secureTextEntry={secureTextEntry && !revealed}
          style={[
            styles.input,
            {
              color: theme.ink,
              backgroundColor: theme.field,
              borderColor,
              borderWidth: error || focused ? 2 : 1,
              minHeight: multiline ? 88 : Size.input,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            secureTextEntry && styles.withToggle,
            style,
          ]}
          {...rest}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setRevealed((r) => !r)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={8}
            style={styles.toggle}
          >
            <Icon name={revealed ? 'eye-off' : 'eye'} size={20} color="muted" />
          </Pressable>
        ) : null}
      </View>

      {error ? (
        <AppText variant="caption" color="critical">
          {error}
        </AppText>
      ) : helper ? (
        <AppText variant="caption" color="muted">
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  withToggle: { paddingRight: Size.input },
  toggle: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: Size.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    fontFamily: FontFamily.sans,
    fontSize: 16,
  },
});
