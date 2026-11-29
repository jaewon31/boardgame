import { Button } from '../design/components';

interface Props {
  compact?: boolean;
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  secondary?: boolean;
}

// Preserve the existing public API and all callers; appearance comes from the shared system.
export function ActionButton({ secondary, ...props }: Props) {
  return <Button {...props} tone={secondary ? 'neutral' : 'gold'} />;
}
