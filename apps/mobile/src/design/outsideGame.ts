export const outsideGame = {
  background: '#151719', panel: '#24272B', input: '#1A1C1F', border: '#393D42',
  text: '#E9E4D8', primaryText: '#1C1D20', disabledText: '#9E9B92',
  /** 6-5-6: neutral secondary text (notes, meta lines); replaces the old green-grey #A8B6AD family. */
  textMuted: '#B4B0A6',
  /** Champagne Matte fill of the primary button (also the BET/RAISE face). */
  primary: '#C4B28C',
  /** 6-5-6: the one selection / reservation ring colour (was #D2BA82 here and #DCC38F on the action faces). */
  selection: '#DCC38F',
  /** Thin champagne border of the secondary (outlined) button. */
  secondaryEdge: '#C9A75A',
} as const;

export type MatteRole = 'normal' | 'stepper' | 'primary' | 'secondary' | 'danger';

const fills: Record<MatteRole, string> = {
  normal: '#303439', stepper: '#363A3F', primary: outsideGame.primary, secondary: '#303439', danger: '#8F2937',
};

export function matteFace(role: MatteRole, disabled = false, selected = false, pressed = false) {
  return {
    backgroundColor: disabled ? '#292C30' : fills[role],
    borderRadius: 7,
    borderCurve: 'continuous' as const,
    // Selected = 2 px champagne ring; an idle secondary button keeps its 1 px champagne outline (one place for both).
    borderWidth: !selected && role === 'secondary' && !disabled ? 1 : 2,
    borderColor: selected ? outsideGame.selection : role === 'secondary' && !disabled ? outsideGame.secondaryEdge : 'transparent',
    opacity: pressed && !disabled ? 0.9 : 1,
  };
}

export function matteInk(role: MatteRole, disabled = false) {
  return { color: disabled ? outsideGame.disabledText : role === 'primary' ? outsideGame.primaryText : outsideGame.text,
    textShadowColor: 'transparent' };
}
