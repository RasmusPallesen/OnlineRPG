import type { Wield } from "../combat/lines";
import { ITEMS, type ItemDef, type ItemId } from "./items";
import { baseModel } from "./itemModels";

/**
 * Våbentyper og automatisk angreb.
 *
 * - `melee`: nærkamp. Slår automatisk (auto-angreb) med våbnets hastighed på mål inden for rækkevidde.
 * - `ranged`: skydevåben (buer, armbrøster). Skyder automatisk, men kun på afstand: er målet tættere
 *   end MIN_RANGED_DISTANCE, kan våbnet ikke bruges.
 * - `focus`: trylleredskaber (stave, tryllestave). Ingen auto-angreb; evnerne gør arbejdet.
 */
export type WeaponKind = "melee" | "ranged" | "focus";

export interface WeaponInfo {
  kind: WeaponKind;
  /** Sekunder mellem to automatiske angreb. */
  speed: number;
  /** Nærkamp: rækkevidde i meter (lanser og spyd når længere). Skydevåben: største skudafstand. */
  reach: number;
}

/** Skydevåben virker ikke på mål tættere end dette (meter). */
export const MIN_RANGED_DISTANCE = 4;
/** Nærkampsvåbnets normale rækkevidde (meter); samme grænse som nærkampsevnerne. */
export const MELEE_REACH = 4;
/** Hvor langt (meter) tolererer serveren, at målet har flyttet sig, siden klienten målte afstanden. */
export const AUTO_RANGE_TOLERANCE = 1;
/** Uden våben slås man med næverne. */
export const UNARMED_WEAPON: WeaponInfo = { kind: "melee", speed: 2.0, reach: MELEE_REACH };

const melee = (speed: number, reach = MELEE_REACH): WeaponInfo => ({ kind: "melee", speed, reach });
const ranged = (speed: number, reach: number): WeaponInfo => ({ kind: "ranged", speed, reach });
const focus: WeaponInfo = { kind: "focus", speed: 2.5, reach: 0 };

/** Våbentypen for hver genstandsmodel (`visual.model`). Skjolde og bøger er ikke våben. */
const BY_MODEL: Readonly<Record<string, WeaponInfo>> = {
  knife: melee(1.8),
  knife_offhand: melee(1.8),
  "1h_sword": melee(2.4),
  skeleton_blade: melee(2.4),
  "1h_axe": melee(2.6),
  "1h_axe_offhand": melee(2.6),
  skeleton_axe: melee(2.8),
  "2h_sword": melee(3.4),
  "2h_axe": melee(3.6),
  "2h_double_axe": melee(3.2),
  "2h_spear": melee(3.0, 5.5),
  "2h_lance": melee(3.6, 6),
  "1h_crossbow": ranged(3.0, 18),
  skeleton_crossbow: ranged(3.0, 18),
  "2h_bow": ranged(2.4, 24),
  "1h_wand": focus,
  "2h_staff": focus,
  skeleton_staff: focus,
};

/** Våbnet en genstand er (eller null, hvis den ikke er et våben). */
export function weaponOfDef(def: ItemDef | undefined): WeaponInfo | null {
  const visual = def?.visual;
  if (!def || def.kind !== "equipment" || !visual || !("model" in visual)) return null;
  return BY_MODEL[baseModel(visual.model)] ?? null;
}

export function weaponOf(id: ItemId | undefined | null): WeaponInfo | null {
  return id ? weaponOfDef(ITEMS[id]) : null;
}

/** En stav (eller et scepter) som våben hos den, der har trænet linjen Stav. */
const STAFF_WEAPON = melee(3.0);

/**
 * Det våben der gælder for auto-angreb: højre hånd, ellers næverne. Null, hvis højre hånd holder noget uden auto-angreb:
 * en stav slår kun hos den, der har trænet det (`staff`).
 */
export function autoWeapon(mainHand: ItemId | undefined | null, staff = false): WeaponInfo | null {
  if (!mainHand) return UNARMED_WEAPON;
  const weapon = weaponOf(mainHand);
  return weapon?.kind === "focus" ? (staff ? STAFF_WEAPON : null) : weapon;
}

/** Det, linjernes bonusser ser på i hænderne. Et skjold er alt i venstre hånd med rustning, der ikke er et våben. */
export function wieldOf(eq: { mainHand?: ItemId; offHand?: ItemId }): Wield {
  const off = eq.offHand ? ITEMS[eq.offHand] : undefined;
  return { armed: !!eq.mainHand, twoHanded: !!eq.mainHand && !!ITEMS[eq.mainHand]?.twoHanded, shield: !!off?.stats?.armor && !weaponOfDef(off) };
}

/** Hvad slags våben kan man have i *hånden* uden at skyde (anvendeligt til nærkamp): et nærkampsvåben i en af hænderne. */
export function meleeWeaponIn(...ids: Array<ItemId | undefined | null>): ItemId | null {
  for (const id of ids) if (id && weaponOf(id)?.kind === "melee") return id;
  return null;
}

/** Skade pr. automatisk angreb på niveau 1 (før kraft, niveau og styrke); langsomme våben slår hårdere. */
export const AUTO_ATTACK_BASE: readonly [number, number] = [4, 6];
const AUTO_REFERENCE_SPEED = 2.4;

export function autoAttackDamage(weapon: WeaponInfo): readonly [number, number] {
  const f = weapon.speed / AUTO_REFERENCE_SPEED;
  return [AUTO_ATTACK_BASE[0] * f, AUTO_ATTACK_BASE[1] * f];
}
