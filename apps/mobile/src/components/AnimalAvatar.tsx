import { memo, useId, type ReactNode } from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { AnimalKind } from '../services/playerPanel';

// 6-4-1 (FT-UI-022) default animal avatars, drawn in code so every species shares one style, frame and size:
// same deep-green backdrop, same eye shape/highlight, same cheek tint, flat fills with a few sharp features
// (cute, not mushy). This is only the *art* layer — AvatarFrame (PlayerPanel.tsx) draws ring, glow and timer,
// so a profile photo can replace the art later without touching the frame.

const BACKDROP = '#1D3B31';
const INK = '#1A1512';
const CHEEK = '#F29A8B';

function Eyes({ y = 58, dx = 12, r = 4.6, color = INK }: { y?: number; dx?: number; r?: number; color?: string }) {
  return <G>
    {[-1, 1].map(s => <G key={s}>
      <Ellipse cx={50 + s * dx} cy={y} rx={r} ry={r * 1.15} fill={color} />
      <Circle cx={50 + s * dx + 1.4} cy={y - 1.8} r={r * 0.34} fill="#FFFFFF" />
    </G>)}
  </G>;
}
const Cheeks = ({ y = 68, dx = 21 }: { y?: number; dx?: number }) => <G opacity={0.32}>
  <Circle cx={50 - dx} cy={y} r={5} fill={CHEEK} /><Circle cx={50 + dx} cy={y} r={5} fill={CHEEK} />
</G>;
const Mouth = ({ y = 72, color = INK }: { y?: number; color?: string }) =>
  <Path d={`M44 ${y}Q47 ${y + 4} 50 ${y}Q53 ${y + 4} 56 ${y}`} stroke={color} strokeWidth={1.8} fill="none" strokeLinecap="round" />;

const ART: Record<AnimalKind, () => ReactNode> = {
  cat: () => <G>
    <Path d="M20 46L27 14L46 32Z" fill="#A7A9B0" /><Path d="M80 46L73 14L54 32Z" fill="#A7A9B0" />
    <Path d="M26 38L29 22L39 32Z" fill="#E7A5A0" /><Path d="M74 38L71 22L61 32Z" fill="#E7A5A0" />
    <Ellipse cx={50} cy={60} rx={32} ry={28} fill="#A7A9B0" />
    <Path d="M40 34L44 44M50 32L50 43M60 34L56 44" stroke="#7E8089" strokeWidth={3} strokeLinecap="round" />
    <Eyes /><Path d="M47 65L53 65L50 69Z" fill="#E58C8C" /><Mouth y={70} /><Cheeks />
    <Path d="M18 64L33 66M18 71L33 70M82 64L67 66M82 71L67 70" stroke="#E9E4DA" strokeWidth={1.2} strokeLinecap="round" />
  </G>,
  dog: () => <G>
    <Path d="M18 34Q20 16 34 22L38 46Q24 52 18 34Z" fill="#B7682A" /><Path d="M82 34Q80 16 66 22L62 46Q76 52 82 34Z" fill="#B7682A" />
    <Ellipse cx={50} cy={58} rx={30} ry={29} fill="#D9893E" />
    <Ellipse cx={50} cy={71} rx={16} ry={12} fill="#F4E3C8" />
    <Eyes y={55} /><Ellipse cx={50} cy={66} rx={4.6} ry={3.4} fill={INK} /><Mouth y={72} /><Cheeks y={66} dx={22} />
  </G>,
  fox: () => <G>
    <Path d="M18 46L24 10L44 30Z" fill="#E07B2E" /><Path d="M82 46L76 10L56 30Z" fill="#E07B2E" />
    <Path d="M23 18L24 10L31 16Z" fill="#3A2416" /><Path d="M77 18L76 10L69 16Z" fill="#3A2416" />
    <Path d="M16 52Q18 28 50 28Q82 28 84 52L68 82Q50 92 32 82Z" fill="#E07B2E" />
    <Path d="M16 52Q30 60 50 84Q32 86 26 74Z" fill="#F6EBDD" /><Path d="M84 52Q70 60 50 84Q68 86 74 74Z" fill="#F6EBDD" />
    <Eyes y={56} dx={13} /><Ellipse cx={50} cy={73} rx={4} ry={3} fill={INK} />
  </G>,
  bear: () => <G>
    <Circle cx={26} cy={34} r={11} fill="#8A5A3B" /><Circle cx={74} cy={34} r={11} fill="#8A5A3B" />
    <Circle cx={26} cy={34} r={5.5} fill="#B98263" /><Circle cx={74} cy={34} r={5.5} fill="#B98263" />
    <Ellipse cx={50} cy={60} rx={31} ry={29} fill="#8A5A3B" />
    <Ellipse cx={50} cy={71} rx={14} ry={11} fill="#D7B48E" />
    <Eyes y={56} /><Ellipse cx={50} cy={66} rx={5} ry={3.6} fill={INK} /><Mouth y={72} /><Cheeks y={66} dx={23} />
  </G>,
  panda: () => <G>
    <Circle cx={25} cy={33} r={11} fill="#22252A" /><Circle cx={75} cy={33} r={11} fill="#22252A" />
    <Ellipse cx={50} cy={60} rx={32} ry={29} fill="#F2EEE6" />
    <Ellipse cx={37} cy={58} rx={8} ry={10} fill="#22252A" transform="rotate(-25 37 58)" /><Ellipse cx={63} cy={58} rx={8} ry={10} fill="#22252A" transform="rotate(25 63 58)" />
    <Eyes y={57} dx={12} r={3.4} color="#F6F2EA" /><Circle cx={38.2} cy={57.6} r={2} fill={INK} /><Circle cx={62.2} cy={57.6} r={2} fill={INK} />
    <Ellipse cx={50} cy={68} rx={4.4} ry={3.2} fill="#22252A" /><Mouth y={73} /><Cheeks y={70} dx={23} />
  </G>,
  rabbit: () => <G>
    <Ellipse cx={38} cy={22} rx={7.5} ry={21} fill="#EFE7DA" transform="rotate(-8 38 22)" /><Ellipse cx={62} cy={22} rx={7.5} ry={21} fill="#EFE7DA" transform="rotate(8 62 22)" />
    <Ellipse cx={38} cy={24} rx={3.5} ry={14} fill="#EBB3AE" transform="rotate(-8 38 24)" /><Ellipse cx={62} cy={24} rx={3.5} ry={14} fill="#EBB3AE" transform="rotate(8 62 24)" />
    <Ellipse cx={50} cy={62} rx={30} ry={27} fill="#EFE7DA" />
    <Eyes y={59} /><Path d="M47 67L53 67L50 70Z" fill="#E58C8C" /><Mouth y={71} /><Cheeks y={68} />
  </G>,
  tiger: () => <G>
    <Circle cx={26} cy={35} r={10} fill="#E88A2E" /><Circle cx={74} cy={35} r={10} fill="#E88A2E" />
    <Circle cx={26} cy={35} r={4.5} fill="#2B1D14" /><Circle cx={74} cy={35} r={4.5} fill="#2B1D14" />
    <Ellipse cx={50} cy={60} rx={32} ry={28} fill="#E88A2E" />
    <Path d="M44 33L46 43M50 32L50 44M56 33L54 43M19 56L29 58M18 64L28 64M81 56L71 58M82 64L72 64" stroke="#2B1D14" strokeWidth={3} strokeLinecap="round" />
    <Ellipse cx={50} cy={72} rx={15} ry={11} fill="#F6EBDD" />
    <Eyes y={56} /><Path d="M46 66L54 66L50 70Z" fill={INK} /><Mouth y={72} />
  </G>,
  owl: () => <G>
    <Path d="M20 40L24 18L38 32Z" fill="#6E5036" /><Path d="M80 40L76 18L62 32Z" fill="#6E5036" />
    <Ellipse cx={50} cy={60} rx={32} ry={30} fill="#8C6A48" />
    <Circle cx={37} cy={56} r={12} fill="#F3E6C6" /><Circle cx={63} cy={56} r={12} fill="#F3E6C6" />
    <Eyes y={56} dx={13} r={5} /><Path d="M46 64L54 64L50 72Z" fill="#E0A53A" />
    <Path d="M38 78L42 82M46 80L50 84M54 80L58 76" stroke="#6E5036" strokeWidth={2} strokeLinecap="round" />
  </G>,
  raccoon: () => <G>
    <Path d="M20 44L25 16L44 32Z" fill="#8E9094" /><Path d="M80 44L75 16L56 32Z" fill="#8E9094" />
    <Path d="M26 38L28 24L38 32Z" fill="#3A383C" /><Path d="M74 38L72 24L62 32Z" fill="#3A383C" />
    <Ellipse cx={50} cy={60} rx={32} ry={28} fill="#8E9094" />
    <Path d="M20 56Q30 46 50 54Q70 46 80 56Q72 66 50 62Q28 66 20 56Z" fill="#2D2B2E" />
    <Path d="M36 44Q50 40 64 44" stroke="#E9E6E0" strokeWidth={3} fill="none" strokeLinecap="round" />
    <Ellipse cx={50} cy={72} rx={14} ry={10} fill="#E9E6E0" />
    <Eyes y={57} r={3.8} color="#0E0D0F" /><Ellipse cx={50} cy={67} rx={4} ry={3} fill={INK} /><Mouth y={72} />
  </G>,
  chick: () => <G>
    <Path d="M46 26Q48 16 52 24Q56 14 56 26Z" fill="#E7AE22" />
    <Ellipse cx={50} cy={60} rx={31} ry={30} fill="#F4C93A" />
    <Eyes y={56} /><Path d="M44 64L56 64L50 72Z" fill="#E8822C" /><Cheeks y={66} dx={22} />
  </G>,
  koala: () => <G>
    <Circle cx={22} cy={40} r={14} fill="#9EA3A8" /><Circle cx={78} cy={40} r={14} fill="#9EA3A8" />
    <Circle cx={22} cy={40} r={8} fill="#E7E2DC" /><Circle cx={78} cy={40} r={8} fill="#E7E2DC" />
    <Ellipse cx={50} cy={60} rx={29} ry={28} fill="#9EA3A8" />
    <Eyes y={55} dx={13} /><Ellipse cx={50} cy={66} rx={7} ry={9} fill="#2C2E33" /><Cheeks y={70} dx={20} />
  </G>,
  penguin: () => <G>
    <Ellipse cx={50} cy={58} rx={32} ry={31} fill="#2A2F36" />
    <Path d="M50 44Q60 32 72 44Q78 60 64 76Q56 84 50 84Q44 84 36 76Q22 60 28 44Q40 32 50 44Z" fill="#F2EEE6" />
    <Eyes y={58} dx={11} /><Path d="M44 66L56 66L50 73Z" fill="#E8822C" /><Cheeks y={70} dx={19} />
  </G>,
};

/** Animal art in a circle (`size` px). Backdrop is shared so all species read as one set. */
export const AnimalAvatar = memo(function AnimalAvatar({ kind, size }: { kind: AnimalKind; size: number }) {
  const clip = `tm-avatar-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <Defs><ClipPath id={clip}><Circle cx={50} cy={50} r={50} /></ClipPath></Defs>
    <G clipPath={`url(#${clip})`}>
      <Rect x={0} y={0} width={100} height={100} fill={BACKDROP} />
      <G transform="translate(0 6)">{(ART[kind] ?? ART.cat)()}</G>
    </G>
  </Svg>;
});
