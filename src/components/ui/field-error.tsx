import { createContext, useContext, useEffect, useRef, type ComponentRef } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/text';

export type FieldView = ComponentRef<typeof View>;

/** FormScreen listens here for fields showing an error, so it can scroll to the first one. Null outside a form. */
export const ErrorFields = createContext<((field: FieldView) => () => void) | null>(null);

/** Goes on a field's outer View. */
export function useErrorField(error: string | undefined) {
  const ref = useRef<FieldView>(null);
  const register = useContext(ErrorFields);
  const wrong = !!error;
  useEffect(() => (wrong && register && ref.current ? register(ref.current) : undefined), [wrong, register]);
  return ref;
}

/** The red line for a choice that has no field of its own to carry it (pills, a list of options). */
export function FieldError({ error }: { error: string | undefined }) {
  const ref = useErrorField(error);
  // Nothing at all without an error: an empty box would still take the form's gap.
  if (!error) return null;
  return (
    <View ref={ref}>
      <AppText variant="caption" color="critical">
        {error}
      </AppText>
    </View>
  );
}
