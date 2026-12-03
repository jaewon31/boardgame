import type { MatteRole } from '../design/outsideGame';
import { Button } from '../design/components';

interface Props {
  matte?: MatteRole;
  compact?: boolean;
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  secondary?: boolean;
  /** 6-5-1: destructive / hard to undo (leave, delete, reject) → ruby face. */
  danger?: boolean;
  /** 6-5-1: a chosen option (e.g. the comparison target) → champagne ring + ✓. */
  selected?: boolean;
  accessibilityLabel?: string;
}

// Preserve the existing public API and all callers; appearance comes from the shared face (6-5-1, FT-UI-031):
// primary and secondary are both the general deep green (no gold/green mixing); danger is ruby.
export function ActionButton({ secondary, danger, ...props }: Props) {
  return <Button {...props} tone={danger ? 'danger' : secondary ? 'neutral' : 'approve'} />;
}
