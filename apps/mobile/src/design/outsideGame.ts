export const outsideGame = {
  background: '#151719', panel: '#24272B', input: '#1A1C1F', border: '#393D42',
  text: '#E9E4D8', primaryText: '#1C1D20', disabledText: '#9E9B92',
} as const;

export type MatteRole = 'normal' | 'stepper' | 'primary' | 'secondary' | 'danger';

const fills: Record<MatteRole, string> = {
  normal: '#303439', stepper: '#363A3F', primary: '#C4B28C', secondary: '#303439', danger: '#8F2937',
};

export function matteFace(role: MatteRole, disabled = false, selected = false, pressed = false) {
  return {
    backgroundColor: disabled ? '#292C30' : fills[role],
    borderRadius: 7,
    borderCurve: 'continuous' as const,
    borderWidth: 2,
    borderColor: selected ? '#D2BA82' : 'transparent',
    opacity: pressed && !disabled ? 0.9 : 1,
  };
}

export function matteInk(role: MatteRole, disabled = false) {
  return { color: disabled ? outsideGame.disabledText : role === 'primary' ? outsideGame.primaryText : outsideGame.text,
    textShadowColor: 'transparent' };
}
