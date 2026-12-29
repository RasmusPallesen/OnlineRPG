/**
 * Monstre uden våben (varulve, gargoyler, flagermus, edderkopper) rammes af nærkampsstraffen for tomme hænder
 * (UNARMED_DAMAGE_FACTOR, 0,75 i ZoneWorld). Deres skade er derfor skrevet op, så den efter straffen er den ønskede.
 */
export const natural = (lo: number, hi: number): readonly [number, number] => [Math.round(lo / 0.75), Math.round(hi / 0.75)];
