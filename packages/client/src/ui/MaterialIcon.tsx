import { MATERIALS, type MaterialId } from "@onlinerpg/shared";

/** Lys og skygge lægges oven på materialets egen farve, så alle tegninger holder sig til MATERIALS. */
const LIGHT = "rgba(255,255,255,0.38)";
const DARK = "rgba(0,0,0,0.34)";
type Shape = (c: string) => React.ReactNode;

const ore: Shape = (c) => (
  <>
    <path d="M3 17 6 9l6-4 6 3 3 8-4 4H7z" fill="#5d5850" />
    <path d="m7 15 2-5 4-1 1 4-3 4z" fill={c} />
    <path d="m15 12 3-1 1 4-3 2z" fill={c} />
    <path d="m9 10 4-1-3 3z" fill={LIGHT} />
    <path d="m3 17 4 3h10l4-4-7 2z" fill={DARK} />
  </>
);
const lump: Shape = (c) => (
  <>
    <path d="M3 17 6 9l6-4 6 3 3 8-4 4H7z" fill={c} />
    <path d="m6 9 6-4 1 6-4 2z" fill={LIGHT} />
    <path d="m13 11 5-3 3 8-7 2z" fill={DARK} />
  </>
);
const block: Shape = (c) => (
  <>
    <path d="M3 9 13 5l8 3v8l-9 4-9-4z" fill={c} />
    <path d="m3 9 10-4 8 3-9 4z" fill={LIGHT} />
    <path d="m12 12 9-4v8l-9 4z" fill={DARK} />
  </>
);
const nuggets: Shape = (c) => (
  <>
    <path d="m3 16 3-5 5 1 2 5-4 3-5-1z" fill={c} />
    <path d="m11 9 4-4 5 3-1 5-5 1z" fill={c} />
    <path d="m15 17 3-2 3 3-3 2z" fill={c} />
    <path d="m6 11 5 1-5 2zM15 5l5 3-6 1z" fill={LIGHT} />
  </>
);
const stick: Shape = (c) => (
  <>
    <path d="m4 18 13-14 3 3L7 21z" fill={c} />
    <path d="m4 18 13-14 1 1L5 19z" fill={LIGHT} />
    <path d="M9 13l3 3M12 10l3 3" stroke={DARK} strokeWidth="1.4" />
  </>
);
const log: Shape = (c) => (
  <>
    <path d="M8 6h9a3 5.5 0 0 1 0 12H8z" fill={c} />
    <path d="M8 13h12c-.4 3-1.6 5-3 5H8z" fill={DARK} />
    <ellipse cx="7.5" cy="12" rx="4" ry="6" fill={c} />
    <ellipse cx="7.5" cy="12" rx="4" ry="6" fill={LIGHT} />
    <ellipse cx="7.5" cy="12" rx="2.2" ry="3.4" fill="none" stroke={DARK} />
    <ellipse cx="7.5" cy="12" rx=".7" ry="1.1" fill={DARK} />
  </>
);
const bottle: Shape = (c) => (
  <>
    <path d="M10 3h4v3h-4z" fill="#9a7448" />
    <path d="M10 6h4v3l4 5v5a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-5l4-5z" fill="rgba(220,235,240,0.3)" stroke="rgba(235,245,250,0.6)" />
    <path d="M7 14h10v5a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z" fill={c} stroke="rgba(255,255,255,0.25)" strokeWidth=".6" />
    <path d="M8.5 14v5" stroke={LIGHT} strokeWidth="1.3" />
  </>
);
const crystal: Shape = (c) => (
  <>
    <path d="m9 20-2-9 4-8 3 7-1 10z" fill={c} />
    <path d="m14 20 1-7 3-4 2 6-3 5z" fill={c} />
    <path d="m7 11 4-8v17H9z" fill={LIGHT} />
    <path d="m18 9 2 6-3 5z" fill={DARK} />
  </>
);
const cutGem: Shape = (c) => (
  <>
    <path d="M6 5h12l4 5-10 11L2 10z" fill={c} />
    <path d="M6 5h6l-4 5H2z" fill={LIGHT} />
    <path d="M16 10h6L12 21z" fill={DARK} />
    <path d="M2 10h20M8 10l4 11 4-11-4-5z" stroke="rgba(255,255,255,0.35)" strokeWidth=".7" fill="none" />
  </>
);
const roundGem: Shape = (c) => (
  <>
    <circle cx="12" cy="12" r="8.5" fill={c} />
    <path d="M12 20.500a8.500 8.500 0 0 0 8.300-10A10 10 0 0 1 12 20.500" fill={DARK} />
    <ellipse cx="9" cy="8.500" rx="3.200" ry="2" fill="rgba(255,255,255,0.6)" transform="rotate(-35 9 8.500)" />
  </>
);
const drop: Shape = (c) => (
  <>
    <path d="M12 2c4 6 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7 7-13z" fill={c} />
    <path d="M8 14c0 3 1.500 4.500 3.500 5" stroke="rgba(255,255,255,0.7)" strokeWidth="1.500" fill="none" strokeLinecap="round" />
  </>
);
const skin: Shape = (c) => (
  <>
    <path d="M9 3h6l1 3 5 1-2 5 2 6-5 1-2 3h-4l-2-3-5-1 2-6-2-5 5-1z" fill={c} />
    <path d="M12 5v14" stroke={DARK} strokeWidth="1.200" />
    <path d="M9 3h6l1 3H8z" fill={LIGHT} />
  </>
);
const fur: Shape = (c) => (
  <>
    {skin(c)}
    <path d="m7 9 1 2M10 8l1 2M14 8l1 2M17 9l-1 2M8 14l1 2M15 14l1 2M6 17l1 1M17 17l-1 1" stroke={LIGHT} strokeWidth="1.300" strokeLinecap="round" />
  </>
);
const coil: Shape = (c) => (
  <g fill="none" stroke={c} strokeWidth="2.200" strokeLinecap="round">
    <ellipse cx="12" cy="12" rx="8" ry="6" />
    <ellipse cx="12" cy="12" rx="4.500" ry="3" />
    <path d="M18 16c1 2 2 3 3 3" />
    <path d="M6 8c1.500-1.600 4-2.400 6-2.400" stroke={LIGHT} strokeWidth="1" />
  </g>
);
const horn: Shape = (c) => (
  <>
    <path d="M4 17c8 0 12-5 14-14 4 10-1 18-11 18-2 0-4-2-3-4z" fill={c} />
    <path d="M4 17c8 0 12-5 14-14 0 9-5 15-13 16z" fill={LIGHT} />
    <path d="m8 16 1.500 4M12 14l2 4M15 10l3 3" stroke={DARK} strokeWidth="1.100" />
  </>
);
const bone: Shape = (c) => (
  <>
    <path d="m7 14 7-7c-1-3 2-5 4-3 0 0 .5 1 .5 1.500.5 0 1.500.5 1.500.5 2 2 0 5-3 4l-7 7c1 3-2 5-4 3 0 0-.5-1-.5-1.500-.5 0-1.500-.5-1.500-.5-2-2 0-5 3-4z" fill={c} />
    <path d="m8 16 8-8" stroke={DARK} strokeWidth="1.200" />
  </>
);
const spool: Shape = (c) => (
  <>
    <path d="M6 3h12v3H6zM6 18h12v3H6z" fill="#8a6038" />
    <path d="M7.500 6h9v12h-9z" fill={c} />
    <path d="M7.500 9l9-1.500M7.500 12l9-1.500M7.500 15l9-1.500M7.500 17.500l9-1.500" stroke={DARK} strokeWidth=".9" />
    <path d="M8 6h2v12H8z" fill={LIGHT} />
  </>
);
const cloth: Shape = (c) => (
  <>
    <path d="M3 8c3-3 6-1 9-2s6-2 9 0v11c-3-2-6-1-9 0s-6 2-9 0z" fill={c} />
    <path d="M3 8c3-3 6-1 9-2s6-2 9 0v3c-3-2-6-1-9 0s-6 2-9 0z" fill={LIGHT} />
    <path d="M3 14c3 2 6 1 9 0s6-2 9 0" stroke={DARK} fill="none" />
  </>
);
const stem = <path d="M12 22c0-5 .3-8 0-12M12 17c-2 0-4-1-5-3M12 15c2 0 4-1 5-3" stroke="#5e8a45" strokeWidth="1.500" fill="none" strokeLinecap="round" />;
const umbel: Shape = (c) => (
  <>
    {stem}
    <path d="M12 12 6 8M12 12l6-4M12 12V6" stroke="#5e8a45" />
    {[[5, 7], [8.5, 5], [12, 4.5], [15.5, 5], [19, 7], [10, 7.5], [14, 7.5]].map(([x, y]) => (
      <circle key={`${x}`} cx={x} cy={y} r="2" fill={c} stroke={DARK} strokeWidth=".4" />
    ))}
  </>
);
const leaf: Shape = (c) => (
  <>
    <path d="m12 2 2 3 2 .5.500 2.500 2 1.500-.5 2.500 1 2-2 2-.5 2-2.500.500-2 2.500-2-2.500-2.500-.5-.5-2-2-2 1-2-.5-2.500 2-1.500L8 5.500l2-.5z" fill={c} />
    <path d="M12 4v18M12 9 8.500 7M12 9l3.500-2M12 13l-4.500-2M12 13l4.500-2M12 17l-4-2M12 17l4-2" stroke={LIGHT} strokeWidth=".9" fill="none" />
  </>
);
const sprig: Shape = (c) => (
  <>
    <path d="M12 22V4" stroke="#5e8a45" strokeWidth="1.400" />
    {[6, 11, 16].map((y) => (
      <g key={y}>
        <path d={`M12 ${y + 2}c-3 1-6 0-8-3 3-2 6-1 8 3z`} fill={c} />
        <path d={`M12 ${y + 2}c3 1 6 0 8-3-3-2-6-1-8 3z`} fill={c} />
        <path d={`M12 ${y + 2}c3 1 6 0 8-3-3 0-6 1-8 3z`} fill={DARK} />
      </g>
    ))}
  </>
);
const shroom: Shape = (c) => (
  <>
    <path d="M10 12h4l1 9H9z" fill="#e6dac2" />
    <path d="M2 13C3 6 8 3 12 3s9 3 10 10c-5 2-15 2-20 0z" fill={c} />
    <path d="M5 10c1-3 4-5 7-5-3 1.500-4 3-4.500 5.500z" fill={LIGHT} />
  </>
);
const bell: Shape = (c) => (
  <>
    {stem}
    <path d="M6 3c3 1 9 1 12 0 1 5-2 9-6 9S5 8 6 3z" fill={c} />
    <path d="M12 11 8 4M12 11V4M12 11l4-7" stroke="#5a2c4a" strokeWidth=".8" />
    <circle cx="12" cy="9.500" r="1.600" fill="#5a2c4a" />
  </>
);
const blossom: Shape = (c) => (
  <>
    {stem}
    {[0, 90, 180, 270].map((a) => (
      <path key={a} d="M12 9C8 7 8 2 12 1.500 16 2 16 7 12 9z" fill={c} stroke={DARK} strokeWidth=".4" transform={`rotate(${a + 45} 12 9)`} />
    ))}
    <circle cx="12" cy="9" r="1.800" fill="#a8892c" />
  </>
);
const sparks: Shape = (c) => (
  <>
    <path d="m10 3 1.800 6.200L18 11l-6.200 1.800L10 19l-1.800-6.200L2 11l6.200-1.800z" fill={c} />
    <path d="m18 2 .8 2.700 2.700.8-2.700.8L18 9l-.8-2.700-2.700-.8 2.700-.8zM18 15l.7 2.300 2.300.7-2.300.7L18 21l-.7-2.300L15 18l2.300-.7z" fill={c} />
    <circle cx="10" cy="11" r="1.800" fill="rgba(255,255,255,0.8)" />
  </>
);
const meat: Shape = (c) => (
  <>
    <path d="M4 12c0-5 5-9 10-8s8 6 6 11-7 6-11 5-5-4-5-8z" fill={c} />
    <path d="M4 12c0-5 5-9 10-8s8 6 6 11c0-5-3-8-7-8.500S6 9 4 12z" fill="#e9d3c0" />
    <circle cx="11" cy="14" r="2.200" fill="#e9dfcf" />
    <circle cx="11" cy="14" r="1" fill={DARK} />
  </>
);
const wheat: Shape = (c) => (
  <>
    <path d="M12 22V8" stroke="#a8893f" strokeWidth="1.400" />
    {[5, 9, 13].map((y) => (
      <g key={y} fill={c} stroke={DARK} strokeWidth=".4">
        <path d={`M12 ${y + 4}c-4 0-5-3-5-5 3 0 5 2 5 5z`} />
        <path d={`M12 ${y + 4}c4 0 5-3 5-5-3 0-5 2-5 5z`} />
      </g>
    ))}
    <path d="M12 7c-2-2-1-4 0-5.500C13 3 14 5 12 7z" fill={c} />
  </>
);
const carrot: Shape = (c) => (
  <>
    <path d="M14 8c-1-3 0-5 1-6 1 2 1 3 .5 5 1-2 3-3 5-3 0 2-1 4-4 5z" fill="#6f9a4a" />
    <path d="M10 8c3-1 6 1 6 4C14 17 8 21 3 21c0-5 2-11 7-13z" fill={c} />
    <path d="m8 11 2 1.500M12 15l-2-1.500M6 15l2 1.500" stroke={DARK} strokeWidth="1.100" />
  </>
);
const sack: Shape = (c) => (
  <>
    <path d="M9 7h6c4 4 6 8 5 12-1 2-15 2-16 0-1-4 1-8 5-12z" fill="#a58a5e" />
    <path d="M8 3h8l-1 4H9z" fill={c} />
    <path d="M9 7h6" stroke="#5a4528" strokeWidth="1.600" />
    <path d="M6 16c-.5 1.500-.3 3 .5 3.500 3 .8 8 .8 11 0 .8-.5 1-2 .5-3.500-3 1-9 1-12 0z" fill={DARK} />
  </>
);
const heart: Shape = (c) => (
  <>
    <path d="M12 21C4 15 2 11 3 7.500 4.500 3 10 3 12 7c2-4 7.500-4 9 .5 1 3.500-1 7.500-9 13.500z" fill={c} />
    <path d="M6 7c-1 2 0 5 2 7" stroke={LIGHT} strokeWidth="1.800" fill="none" strokeLinecap="round" />
    <path d="m11 8 2 4-3 2 3 4" stroke="#ffd9a0" strokeWidth="1.100" fill="none" />
  </>
);
const flame: Shape = (c) => (
  <>
    <path d="M12 2c1 5 7 7 6 13a6 6 0 0 1-12 0c0-3 2-4 2-7 1.500.5 2.500 2 2.500 3C12 9 12 5 12 2z" fill={c} />
    <path d="M12 12c1 2 3 3 2.500 5.500a2.600 2.600 0 0 1-5 0C9.500 15 11.500 14.500 12 12z" fill="rgba(255,255,255,0.7)" />
  </>
);
const shard: Shape = (c) => (
  <>
    <path d="M14 2 20 9l-5 4 2 3-9 6-1-7-4-2z" fill={c} />
    <path d="M14 2 7 15l-4-2z" fill={LIGHT} />
    <path d="m8 22 7-9 2 3z" fill="#8c2a1e" />
  </>
);
const rime: Shape = (c) => (
  <g stroke={c} strokeWidth="1.800" strokeLinecap="round" fill="none">
    {[0, 60, 120].map((a) => (
      <path key={a} d="M12 2v20M9 4.500l3 2.500 3-2.500M9 19.500l3-2.500 3 2.500" transform={`rotate(${a} 12 12)`} />
    ))}
  </g>
);
const button: Shape = (c) => (
  <>
    <circle cx="12" cy="12" r="9" fill={c} />
    <circle cx="12" cy="12" r="6.500" fill="none" stroke={DARK} strokeWidth="1.400" />
    <circle cx="9.800" cy="10" r="1.300" fill="#1d1813" />
    <circle cx="14.200" cy="10" r="1.300" fill="#1d1813" />
    <circle cx="9.800" cy="14" r="1.300" fill="#1d1813" />
    <path d="M4.500 9C6 5.500 9 4 12 4" stroke="rgba(255,255,255,0.6)" strokeWidth="1.400" fill="none" strokeLinecap="round" />
  </>
);

const SHAPES: Record<MaterialId, Shape> = {
  copper: ore, bog_iron: ore, iron: ore, silver: ore, gold: nuggets, coal: lump, stone: block, haft: stick, oil: bottle,
  quartz: crystal, garnet: cutGem, amber: drop, moonstone: roundGem, ruby: cutGem,
  pine: log, willow: log, beech: log, oak: log,
  hide: skin, pelt: fur, sinew: coil, horn, bone, silk: spool, linen: cloth, thread: spool,
  yarrow: umbel, nettle: leaf, mint: sprig, mushroom: shroom, henbane: bell, moonflower: blossom, venom: bottle, aether: sparks, ink: bottle,
  meat, grain: wheat, roots: carrot, salt: sack,
  wild_heart: heart, grave_glow: flame, war_steel: shard, elf_tear: drop, blood_stone: crystal, ever_rime: rime, odd_luck: button,
};

/** Tegningen af et materiale (6.186). Den er lavet i vinduet, så pungen ikke skal hente billeder. */
export const MaterialIcon = ({ id, size = 30 }: { id: MaterialId; size?: number }) => (
  <svg className="material-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden>
    {SHAPES[id](MATERIALS[id].color)}
  </svg>
);
