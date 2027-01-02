import {
  sanitizeAppearance,
  type Appearance,
  defaultContent,
  isCharacterModel,
  type Attributes,
  type HouseData,
  type CharacterModel,
  type InventoryData,
  type QuestLogData,
  type RawContent,
  type Skills,
} from "@onlinerpg/shared";
import postgres from "postgres";
import type {
  AccountRecord,
  BankRecord,
  CharacterProgress,
  CharacterRecord,
  CreateCharacterResult,
  SessionRecord,
  Store,
  WorldSessionRecord,
  GmRunRecord,
} from "./store";

type Sql = postgres.Sql;
type Tx = postgres.TransactionSql;

/**
 * Databaseskemaet som en række migrationer. Nye ændringer tilføjes altid
 * sidst; en migration der først er kørt i produktion, må aldrig ændres.
 * En migration er en liste af enkelte SQL-sætninger, eller en funktion, når
 * den også skal lægge data ind.
 */
/** Startdata, som migration 7 lagde i databasen (indholdets første version). */
const V1_NPCS = ["ingrid", "gunnar", "bertil", "halvard"];
const V1_QUESTS = ["skeleton_plague", "bones_for_the_forge", "dark_magic"];
const V1_KINDS = ["skeleton_minion", "skeleton_warrior", "skeleton_rogue", "skeleton_mage"];
const V1_SEEDS: Array<[string, string]> = [
  ...V1_NPCS.map((id): [string, string] => ["npc", id]),
  ...V1_QUESTS.map((id): [string, string] => ["quest", id]),
  ...V1_KINDS.map((id): [string, string] => ["loot", id]),
  ...V1_KINDS.flatMap((kind) =>
    ["head", "chest", "legs", "mainHand", "offHand"].map((slot): [string, string] => ["gear", `${kind}:${slot}`]),
  ),
];

export const MIGRATIONS: Array<string[] | ((tx: Tx) => Promise<void>)> = [
  [
    `create table accounts (
      id int generated always as identity primary key,
      username text not null,
      password_hash text not null,
      created_at timestamptz not null default now()
    )`,
    `create unique index accounts_username_key on accounts (lower(username))`,
    `create table sessions (
      token_hash text primary key,
      account_id int not null references accounts (id) on delete cascade,
      created_at timestamptz not null default now(),
      expires_at timestamptz not null
    )`,
    `create index sessions_account_idx on sessions (account_id)`,
    `create table characters (
      id int generated always as identity primary key,
      account_id int not null references accounts (id) on delete cascade,
      name text not null,
      model text not null,
      zone text not null default 'start',
      x double precision,
      y double precision,
      z double precision,
      rot_y double precision,
      created_at timestamptz not null default now(),
      last_played_at timestamptz
    )`,
    `create unique index characters_name_key on characters (lower(name))`,
    `create index characters_account_idx on characters (account_id)`,
  ],
  [
    `alter table characters add column level int not null default 1`,
    `alter table characters add column xp int not null default 0`,
  ],
  [`alter table characters add column inventory jsonb`],
  [`alter table characters add column quests jsonb`],
  [`alter table characters add column attributes jsonb`],
  // Spillets indhold. Rækkerne kan redigeres direkte (fx i pgAdmin); serveren læser dem ved start.
  [
    `create table npcs (
      id text primary key,
      name text not null,
      title text not null,
      model text not null,
      x double precision not null,
      z double precision not null,
      rot_y double precision not null default 0,
      greeting text not null,
      equipment jsonb not null default '{}',
      shop jsonb
    )`,
    `create table quests (
      id text primary key,
      position int not null default 0,
      name text not null,
      giver text not null references npcs (id),
      min_level int not null default 1,
      requires text references quests (id),
      summary text not null,
      offer text not null,
      progress text not null,
      complete text not null,
      objectives jsonb not null,
      rewards jsonb not null
    )`,
    `create table loot_tables (
      monster_kind text primary key,
      gold_min int not null default 0,
      gold_max int not null default 0,
      entries jsonb not null default '[]'
    )`,
    `create table monster_gear (
      monster_kind text not null,
      slot text not null,
      chance double precision not null,
      items jsonb not null,
      primary key (monster_kind, slot)
    )`,
  ],
  // Startdata: spillets indhold som det var skrevet i koden. (Teksten castes til jsonb via ::text, ellers dobbeltkodes den.) Kører kun én gang,
  // så det man senere ændrer eller sletter i tabellerne, bliver ved med at gælde. Den lægger kun version 1 af indholdet (se V1);
  // alt nyere kommer med seedMissingContent.
  seedContent,
  // Progression: krav på NPC'er, quests og bytte, og porte til nye områder.
  [
    `alter table npcs add column requires jsonb`,
    `alter table npcs add column shop_locked jsonb`,
    `alter table quests add column requirements jsonb`,
    `create table gates (
      id text primary key,
      name text not null,
      x double precision not null,
      z double precision not null,
      to_x double precision not null,
      to_z double precision not null,
      to_rot_y double precision not null default 0,
      requires jsonb not null default '[]',
      locked text not null default ''
    )`,
    // Hvilke startdata der allerede er lagt i databasen. Slettes en række senere, kommer den ikke tilbage.
    `create table content_seeds (
      kind text not null,
      id text not null,
      primary key (kind, id)
    )`,
    ...V1_SEEDS.map(([kind, id]) => `insert into content_seeds (kind, id) values ('${kind}', '${id}')`),
  ],
  // Specialiseringer: valget gemmes på figuren, og træneren er en NPC.
  [
    `alter table characters add column spec text`,
    `alter table npcs add column trainer boolean not null default false`,
  ],
  // Handlingslinjen gemmes på figuren.
  [`alter table characters add column action_bar jsonb`],
  // Krypten er en egen zone: porte kan stå i og føre til en bestemt zone. De fire kryptporte flyttes til den nye
  // bygning, men kun hvis de stadig står, som startdata lagde dem (er de ændret i hånden, røres de ikke).
  [
    `alter table gates add column zone text not null default 'start'`,
    `alter table gates add column to_zone text`,
    `update gates set to_zone = 'crypt', to_x = 0, to_z = -55 where id = 'crypt_entrance' and to_x = 56 and to_z = 30`,
    `update gates set zone = 'crypt', x = 0, z = -58.5, to_zone = 'start' where id = 'crypt_exit' and x = 56 and z = 24`,
    `update gates set zone = 'crypt', x = 0, z = 45.5, to_x = 0, to_z = 52.5 where id = 'crypt_inner' and x = 56 and z = 52`,
    `update gates set zone = 'crypt', x = 0, z = 50, to_x = 0, to_z = 43 where id = 'crypt_inner_exit' and x = 56 and z = 68`,
  ],
  // 12: rygsække kan falde som bytte (tilføjes til de eksisterende tabeller).
  [
    ...(
      [
        ["skeleton_minion", { items: ["cloth_pouch"], chance: 0.01 }],
        ["skeleton_warrior", { items: ["cloth_pouch", "leather_pack"], chance: 0.02 }],
        ["skeleton_rogue", { items: ["cloth_pouch", "leather_pack"], chance: 0.02 }],
        ["skeleton_mage", { items: ["leather_pack", "hiker_pack"], chance: 0.025 }],
        ["skeleton_captain", { items: ["leather_pack", "hiker_pack"], chance: 0.12 }],
        ["skeleton_king", { items: ["hiker_pack", "adventurer_pack"], chance: 0.35 }],
      ] as const
    ).map(
      ([kind, entry]) =>
        `update loot_tables set entries = entries || '${JSON.stringify([entry])}'::jsonb where monster_kind = '${kind}' and not entries::text like '%_pack%' and not entries::text like '%_pouch%'`,
    ),
  ],
  // 13: Bertil sælger rygsække (kun hvis hans varer ikke er ændret i hånden til noget andet end startdata).
  [
    `update npcs set shop = shop || '["cloth_pouch","leather_pack","hiker_pack","adventurer_pack"]'::jsonb
     where id = 'bertil' and shop is not null and not shop::text like '%_pack%' and not shop::text like '%_pouch%'`,
  ],
  // 14: anseelse hos fraktionerne gemmes pr. figur.
  [`alter table characters add column factions jsonb`],
  // 15: Askeheden er blevet større og har en Hedevogter-lejr ved ankomsten; NPC'er hører til en zone og en fraktion.
  [
    `alter table npcs add column zone text`,
    `alter table npcs add column faction text`,
    `update gates set to_x = -92, to_z = -88, to_rot_y = ${Math.PI / 4} where id = 'wastes_entrance' and to_x = -60 and to_z = 0`,
    `update gates set x = -98, z = -94 where id = 'wastes_exit' and x = -66 and z = 0`,
  ],
  // 16: balancesimuleringen af Askehedens quests: to quests kræver højere niveau.
  [
    `update quests set min_level = 10 where id = 'nekromantens_krystaller' and min_level = 9`,
    `update quests set min_level = 12 where id = 'askefyrstens_fald' and min_level = 10`,
  ],
  // 17: monsterne kommer fra spawn-rækker i databasen (en række = ét monster eller en gruppe, med egen respawn-tid).
  [
    `create table spawns (
      id text primary key,
      zone text not null,
      x real not null,
      z real not null,
      radius real not null default 0,
      mode text not null default 'fixed' check (mode in ('fixed', 'random')),
      members jsonb not null,
      max integer not null default 1 check (max >= 1),
      respawn integer check (respawn is null or respawn >= 1),
      jitter real not null default 0 check (jitter >= 0 and jitter <= 0.9),
      enabled boolean not null default true
    )`,
  ],
  // 18: balancesimuleringen af spawn-grupperne: respawn-tider (kun rækker, der endnu står med standardværdierne).
  [
    `update spawns set respawn = 40, jitter = 0.2 where zone = 'start' and respawn is null and jitter = 0 and not members::text like '%captain%'`,
    `update spawns set respawn = 60, jitter = 0.2 where zone = 'crypt' and respawn is null and jitter = 0 and not members::text like '%captain%' and not members::text like '%king%'`,
    `update spawns set respawn = case when max >= 4 then 90 else 60 end, jitter = 0.25 where zone = 'wastes' and respawn is null and jitter = 0 and not members::text like '%warlord%'`,
  ],
  // 19: monstrenes stats, niveau, xp, angreb, udseende og sjældne varianter står i databasen (rækkerne lægges af seedMissingContent).
  [
    `create table monsters (
      id text primary key,
      name text not null,
      faction text not null,
      level integer not null check (level >= 1),
      max_hp integer not null check (max_hp >= 1),
      damage_min integer not null check (damage_min >= 0),
      damage_max integer not null check (damage_max >= damage_min),
      attack_range real not null,
      attack_interval real not null,
      aggro_radius real not null,
      xp integer not null default 0,
      attack_animation text not null,
      projectile text check (projectile is null or projectile in ('bolt', 'shadow')),
      model text,
      scale real,
      social_radius real,
      elite boolean not null default false,
      rare boolean not null default false,
      drop_boost real,
      respawn integer check (respawn is null or respawn >= 1),
      rare_variant text,
      rare_chance real check (rare_chance is null or (rare_chance >= 0 and rare_chance <= 1))
    )`,
  ],
  // 20: menneskemonstre: klasserne de kan fødes som, og hvor langt de vandrer.
  [`alter table monsters add column classes jsonb`, `alter table monsters add column roam real`],
  // 21: krypten er bygget om (nye rum og niveauer). De gamle lejre slås fra (de nye lægges af seedMissingContent),
  // og kongen flyttes, men kun hvis rækkerne stadig står, som startdata lagde dem.
  [
    `update spawns set enabled = false
      where zone = 'crypt' and id in ('crypt_benhus', 'crypt_kapel', 'crypt_celle', 'crypt_gravkammer', 'crypt_korshal')`,
    `update spawns set z = 55 where id = 'crypt_kongen' and x = 0 and z = 54`,
  ],
  // 22: husene og verdenstilstanden. Hus og husomdømme gemmes pr. figur; verdenstilstanden (krigen mellem husene)
  // gemmes pr. session, og en session kan fortsættes eller erstattes ved serverstart. Figurer hører ikke til en session.
  [
    `alter table characters add column house jsonb`,
    `create table world_sessions (
      id serial primary key,
      label text not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    `create table world_state (
      session_id integer primary key references world_sessions(id) on delete cascade,
      state jsonb not null
    )`,
  ],
  // 23: spilmesterens kald: det indhold AI'en skabte (monstre, bytte, quests, genstande), pr. session.
  [
    `create table gm_runs (
      id serial primary key,
      session_id integer not null references world_sessions(id) on delete cascade,
      created_at timestamptz not null default now(),
      reason text not null,
      content jsonb not null
    )`,
  ],
  // 24: monstre med fast fart og en status, deres angreb kan lægge på spilleren (zombien).
  [`alter table monsters add column speed real`, `alter table monsters add column on_hit jsonb`],
  // 25: blodsug (en andel af skaden, monstret gør, helbreder det selv): vampyrerne i slottet.
  [`alter table monsters add column leech real`],
  // 26: vampyrerne får deres egne realistiske modeller (de blev seedet med menneskemodellerne).
  [
    `update monsters set model = 'vampire_thrall' where id = 'vampire_thrall' and model like 'human_%'`,
    `update monsters set model = 'vampire_bride' where id = 'vampire_bride' and model like 'human_%'`,
    `update monsters set model = 'vampire_alchemist' where id = 'vampire_alchemist' and model like 'human_%'`,
    `update monsters set model = 'vampire_guard' where id = 'vampire_guard' and model like 'human_%'`,
    `update monsters set model = 'vampire_librarian' where id = 'vampire_librarian' and model like 'human_%'`,
  ],
  // 27: flere udseender for samme monster (frostalfernes mand og kvinde; klienten vælger efter monstrets id), og
  // frost- og lysprojektiler fra monstre (frostalferne og frostånderne).
  [
    `alter table monsters add column models jsonb`,
    `alter table monsters drop constraint monsters_projectile_check`,
    `alter table monsters add constraint monsters_projectile_check check (projectile is null or projectile in ('bolt', 'shadow', 'frost', 'holy'))`,
  ],
  // 28: Bertil sælger fakler og begklude (kun hvis han ikke har dem i forvejen).
  [
    `update npcs set shop = shop || '["torch","pitch_rag"]'::jsonb
     where id = 'bertil' and shop is not null and not shop::text like '%torch%'`,
  ],
  // 29: udstyr til de nye pladser (afsnit 6.90). Alle monstre kan tabe en tilfældig genstand fra trinnet for deres
  // niveau (som accessoryLoot i shared/items/loot.ts; dyr undtaget), og Gunnar og Bertil fører trin 1. Rækker, der allerede har
  // linjen (lagt af startdata), springes over.
  [
    `update loot_tables l
      set entries = l.entries || jsonb_build_array(jsonb_build_object(
        'items', '["cloth_mask","tooth_cord","copper_earring","copper_ring","padded_shoulders","wool_cloak","leather_bracers","work_gloves","leather_belt","walking_boots"]'::jsonb,
        'chance', 0.03 * (case when m.elite or m.rare then 2 else 1 end)))
      from monsters m
      where m.id = l.monster_kind and m.faction is distinct from 'plateauets_dyr' and m.level >= 1 and m.level < 5
        and not l.entries @> '[{"items":["cloth_mask"]}]'::jsonb`,
    `update loot_tables l
      set entries = l.entries || jsonb_build_array(jsonb_build_object(
        'items', '["bone_mask","silver_amulet","silver_earring","silver_ring","heath_shoulders","heath_cloak","heath_bracers","heath_gloves","heath_belt","heath_boots"]'::jsonb,
        'chance', 0.04 * (case when m.elite or m.rare then 2 else 1 end)))
      from monsters m
      where m.id = l.monster_kind and m.faction is distinct from 'plateauets_dyr' and m.level >= 5 and m.level < 10
        and not l.entries @> '[{"items":["bone_mask"]}]'::jsonb`,
    `update loot_tables l
      set entries = l.entries || jsonb_build_array(jsonb_build_object(
        'items', '["ash_mask","ember_amulet","ember_earring","ash_ring","ash_shoulders","ash_cloak","ash_bracers","ash_gloves","ash_belt","ash_boots"]'::jsonb,
        'chance', 0.03 * (case when m.elite or m.rare then 2 else 1 end)))
      from monsters m
      where m.id = l.monster_kind and m.faction is distinct from 'plateauets_dyr' and m.level >= 10
        and not l.entries @> '[{"items":["ash_mask"]}]'::jsonb`,
    `update npcs set shop = coalesce(shop, '[]'::jsonb)
        || '["padded_shoulders","wool_cloak","leather_bracers","work_gloves","leather_belt","walking_boots"]'::jsonb
      where id = 'gunnar' and not coalesce(shop, '[]'::jsonb) @> '["padded_shoulders"]'::jsonb`,
    `update npcs set shop = coalesce(shop, '[]'::jsonb) || '["cloth_mask","tooth_cord","copper_earring","copper_ring"]'::jsonb
      where id = 'bertil' and not coalesce(shop, '[]'::jsonb) @> '["cloth_mask"]'::jsonb`,
  ],
  // 30: fangekælderen bliver niveau 20-25 (afsnit 6.98), så Kældertrappen kræver niveau 20. Kun hvis porten
  // stadig står åben, som startdataene lagde den.
  [
    `update gates set requires = '[{"type":"level","level":20}]'::jsonb,
       locked = 'Fra skakten stiger en kulde, der ikke kommer fra stenen. Noget dernede er ældre end fyrsten. Kom tilbage, når du har prøvet mere (niveau 20).'
      where id = 'cellar_down' and requires = '[]'::jsonb`,
  ],
  // 31: særlige evner for monstre (afsnit 6.99): sover skjult, kædetræk, bossfaser og kun om natten. Fangekælderens
  // monstre fra 6.98 får dem, hvis de allerede er lagt i databasen uden.
  [
    `alter table monsters add column traits jsonb`,
    `update monsters set traits = '{"dormant":{"radius":3.5,"say":"Den lukkede jernjomfru springer op, og det, der har stået derinde i årevis, kommer ud!"}}'::jsonb where id = 'iron_maiden' and traits is null`,
    `update monsters set traits = '{"pull":{"range":18,"cooldown":12}}'::jsonb where id = 'the_warden' and traits is null`,
    `update monsters set traits = '{"dormant":{"radius":6,"say":"Knoglesøjlerne i Ossuariet styrter sammen og rejser sig som én kolos!"}}'::jsonb where id = 'ossuary_colossus' and traits is null`,
    `update monsters set traits = '{"dormant":{"radius":3}}'::jsonb where id = 'kin_knight' and traits is null`,
    `update monsters set traits = '{"nightOnly":true,"phases":[{"at":1,"say":"Stamfaderen rejser sig: »Hvem forstyrrer Vrad? Vågn, mine børn!«","wake":16},{"at":0.6,"say":"Stamfaderen går i opløsning til en sværm af blodflagermus!","summon":{"kind":"blood_bat","count":6},"vanish":20},{"at":0.3,"say":"»Det gamle blod koger!« En rød tåge vælter ud af Stamfaderen.","self":"old_blood","aura":{"radius":7,"status":"blood_mist","value":40}}]}'::jsonb where id = 'progenitor' and traits is null`,
  ],
  // 32: de glemte fanger i fangekælderen er mennesker i deres egen fraktion (De glemte), som hverken hoffet eller
  // Den gamle slægt angriber (afsnit 6.100). Kun rækker, der stadig har de gamle værdier fra 6.98.
  [
    `update monsters set faction = 'de_glemte', model = 'human_male', models = '["human_male","human_female"]'::jsonb, speed = 0.85
      where id = 'forgotten_prisoner' and faction = 'den_gamle_slaegt' and model = 'zombie'`,
  ],
  // 33: det udseende, spilleren vælger, når figuren oprettes (afsnit 6.137). Figurer fra før har intet og vises som hidtil.
  [`alter table characters add column appearance jsonb`],
  // 34: hjemstenen, figuren har valgt at genopstå ved (afsnit 6.141). Uden valg: zonens startplads.
  [`alter table characters add column respawn_point text`],
  // 35: spawn-rækker, der kun gælder om natten eller i bestemte årstider (afsnit 6.145). Uden værdi: altid.
  [`alter table spawns add column active jsonb`],
  // 36: vagter (afsnit 6.146): NPC'er, der kæmper som en monstertype med mærket "guard", og frostalfernes to vogtere.
  [
    `alter table npcs add column guard text`,
    `update npcs set guard = 'floddal_guard' where id = 'palle' and zone = 'valley'`,
    `update npcs set guard = 'caravan_guard' where id = 'ulrik' and zone = 'valley'`,
    `update npcs set guard = 'heath_guard' where id = 'hedda' and zone = 'wastes'`,
    `update monsters set traits = '{"guard":true}'::jsonb where id in ('frostalf_lightwarden', 'frostalf_warden') and traits is null`,
  ],
  // 37: Grashk Jernkæbes tunge angreb med varsel (afsnit 6.149).
  [
    `update monsters set traits = '{"heavy":[{"name":"Kløver","radius":5.5,"angle":110,"windup":1.6,"cooldown":12,"damage":2,"animation":"2H_Melee_Attack_Spin"},{"name":"Jordknuser","radius":6.5,"angle":360,"windup":2.2,"cooldown":18,"damage":1.8,"below":0.6,"status":{"id":"slowed","duration":4},"animation":"2H_Melee_Attack_Chop"}]}'::jsonb where id = 'orc_warlord' and traits is null`,
  ],
  // 38: monstrenes forstand, formularer og stormløb, og bosskampen mod Grashk (afsnit 6.151 og 6.152).
  [
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Skyggeværn","kind":"ward","cast":1.6,"cooldown":18,"range":18,"status":{"id":"protected","duration":8}}]}'::jsonb where id in ('skeleton_mage', 'rare_mage')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"trained"}'::jsonb where id in ('skeleton_captain', 'skeleton_king', 'bone_warden', 'kin_knight', 'progenitor', 'cloister_guard', 'barrow_warrior', 'rare_barrow_warrior', 'rare_cloister_guard')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Knoglesyning","kind":"heal","cast":2.2,"cooldown":13,"range":18,"heal":0.22},{"name":"Gravens greb","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"rooted","duration":2.5}}]}'::jsonb where id in ('skeleton_necromancer', 'rare_necromancer')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"mindless"}'::jsonb where id in ('vampire_thrall', 'gargoyle')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Blodtransfusion","kind":"heal","cast":2.2,"cooldown":13,"range":18,"heal":0.22},{"name":"Rødt bryg","kind":"buff","cast":1.8,"cooldown":24,"range":14,"radius":14,"status":{"id":"blood_frenzy","duration":10}}]}'::jsonb where id in ('vampire_alchemist')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Stilhed!","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"silenced","duration":3.5}}]}'::jsonb where id in ('vampire_librarian')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"pack"}'::jsonb where id in ('werewolf', 'chain_hound', 'ghoul', 'grey_wolf', 'winter_wolf', 'fell_wolf', 'rare_grey_wolf', 'rare_winter_wolf', 'rare_fell_wolf')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"beast"}'::jsonb where id in ('bat', 'giant_bat', 'spider', 'sewer_rat', 'rat_king')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"beast","support":[{"name":"Spindelfælde","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"rooted","duration":3}}]}'::jsonb where id in ('spider_weaver')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Nordlysets kys","kind":"heal","cast":2.2,"cooldown":13,"range":18,"heal":0.24},{"name":"Rimskjold","kind":"ward","cast":1.6,"cooldown":18,"range":18,"status":{"id":"protected","duration":8}}]}'::jsonb where id in ('frostalf_priest')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Frysning","kind":"control","cast":1.8,"cooldown":28,"range":18,"status":{"id":"frozen","duration":1.5}}]}'::jsonb where id in ('frostalf_rimemage')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Isgreb","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"rooted","duration":3}}]}'::jsonb where id in ('frostalf_tidemage')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Nordlysets favn","kind":"heal","cast":2.2,"cooldown":13,"range":18,"heal":0.28},{"name":"Lysværn","kind":"ward","cast":1.6,"cooldown":18,"range":18,"status":{"id":"protected","duration":8}}]}'::jsonb where id in ('frostalf_lightwarden')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Dommens tavshed","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"silenced","duration":3}}]}'::jsonb where id in ('frostalf_judge')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Aftapning","kind":"heal","cast":2.2,"cooldown":13,"range":18,"heal":0.22},{"name":"Lammende serum","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"rooted","duration":3}}]}'::jsonb where id in ('blood_tapper')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"trained","support":[{"name":"Knoglesalme","kind":"buff","cast":1.8,"cooldown":24,"range":14,"radius":14,"status":{"id":"battle_roar","duration":15}},{"name":"Benvæv","kind":"ward","cast":1.6,"cooldown":18,"range":18,"status":{"id":"protected","duration":8}}]}'::jsonb where id in ('bone_choir')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"trained","support":[{"name":"Krage-Pers ordre","kind":"buff","cast":1.8,"cooldown":24,"range":14,"radius":14,"status":{"id":"battle_roar","duration":15}}]}'::jsonb where id in ('crow_captain')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"trained","support":[{"name":"Mørk litani","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"silenced","duration":3}},{"name":"Sort bøn","kind":"ward","cast":1.6,"cooldown":18,"range":18,"status":{"id":"protected","duration":8}}]}'::jsonb where id in ('cloister_monk', 'rare_cloister_monk')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"mind":"trained","support":[{"name":"Bandlysning","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"silenced","duration":3}},{"name":"Den sorte messe","kind":"buff","cast":1.8,"cooldown":24,"range":14,"radius":14,"status":{"id":"battle_roar","duration":15}}]}'::jsonb where id in ('black_abbot')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Blodets sang","kind":"heal","cast":2.2,"cooldown":13,"range":18,"heal":0.25},{"name":"Sejdens rødder","kind":"control","cast":1.8,"cooldown":22,"range":18,"status":{"id":"rooted","duration":3}},{"name":"Krigstrommen","kind":"buff","cast":1.8,"cooldown":24,"range":14,"radius":14,"status":{"id":"blood_frenzy","duration":10}}]}'::jsonb where id in ('orc_shaman', 'rare_orc_shaman')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"poise":{"share":0.3,"seconds":6},"phases":[{"at":1,"say":"Grashk Jernkæbe: »Endnu en flok, der vil dø på min bakke!«"},{"at":0.7,"say":"Grashk Jernkæbe: »Jernkæber! Til mig!«","summon":{"kind":"orc_warrior","count":2}},{"at":0.45,"say":"Grashk Jernkæbe: »Trommerne! Giv mig trommerne!«","summon":{"kind":"orc_shaman","count":1}},{"at":0.2,"say":"Grashk Jernkæbe: »Så tager jeg jer med mig!«","self":"madness","selfSeconds":600}],"heavy":[{"name":"Kløver","radius":5.5,"angle":110,"windup":1.6,"cooldown":12,"damage":2,"animation":"2H_Melee_Attack_Spin"},{"name":"Stormløb","radius":16,"angle":30,"width":3,"charge":true,"from":6,"windup":1.5,"cooldown":14,"damage":1.7,"animation":"2H_Melee_Attack_Chop"},{"name":"Jordknuser","radius":6.5,"angle":360,"windup":2.2,"cooldown":18,"damage":1.8,"below":0.6,"status":{"id":"slowed","duration":4},"animation":"2H_Melee_Attack_Chop"},{"name":"Bjergets fald","radius":11,"angle":360,"windup":3.6,"cooldown":24,"damage":3,"below":0.2,"animation":"2H_Melee_Attack_Chop"}]}'::jsonb where id in ('orc_warlord')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"heavy":[{"name":"Gevirstød","radius":14,"angle":30,"width":2,"charge":true,"from":3.5,"windup":1.1,"cooldown":16,"damage":1.1,"animation":"1H_Melee_Attack_Slice_Diagonal"}]}'::jsonb where id in ('rut_stag', 'rare_rut_stag')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"heavy":[{"name":"Stormløb","radius":13,"angle":30,"width":2,"charge":true,"from":3.5,"windup":1.1,"cooldown":16,"damage":1.1,"animation":"1H_Melee_Attack_Slice_Diagonal"}]}'::jsonb where id in ('wild_boar', 'boar_sow', 'rare_wild_boar', 'rare_boar_sow')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"heavy":[{"name":"Ornens stormløb","radius":15,"angle":30,"width":2,"charge":true,"from":3.5,"windup":1.1,"cooldown":16,"damage":1.2,"animation":"1H_Melee_Attack_Slice_Diagonal","status":{"id":"stunned","duration":1}}]}'::jsonb where id in ('tusker', 'rare_tusker')`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"support":[{"name":"Snotgabs pisk","kind":"buff","cast":1.8,"cooldown":24,"range":14,"radius":14,"status":{"id":"battle_roar","duration":15}}]}'::jsonb where id in ('goblin_chief')`,
    `update monsters set max_hp = 2600 where id = 'orc_warlord' and max_hp = 1900`,
  ],
  // 39: Grashk bliver level 20 og flytter til Jernborgen; questen om ham gælder nu løjtnanten Vorgul (afsnit 6.155).
  // Løjtnanten, fortets folk, deres bytte og de nye quests er nye rækker og kommer fra startdataene.
  [
    `update monsters set level = 20, max_hp = 4600, damage_min = 70, damage_max = 92, xp = 4200, aggro_radius = 14, scale = 1.6, drop_boost = 6 where id = 'orc_warlord' and level = 15`,
    `update monsters set traits = coalesce(traits, '{}'::jsonb) || '{"phases":[{"at":1,"say":"Grashk Jernkæbe: »Endnu en flok, der vil dø i Jernborgen!«"},{"at":0.7,"say":"Grashk Jernkæbe: »Jernkæber! Til mig!«","summon":{"kind":"orc_ironguard","count":2}},{"at":0.45,"say":"Grashk Jernkæbe: »Trommerne! Giv mig trommerne!«","summon":{"kind":"orc_bloodshaman","count":1}},{"at":0.2,"say":"Grashk Jernkæbe: »Så tager jeg jer med mig!«","self":"madness","selfSeconds":600}]}'::jsonb where id in ('orc_warlord')`,
    `update loot_tables set gold_min = 320, gold_max = 480, entries = '[{"items":["grashk_jaw"],"chance":1},{"items":["orc_steel"],"chance":1,"count":[4,8]},{"items":["potion"],"chance":1,"count":[3,5]},{"items":["warlord_plate","warlord_cloak","jaw_collar"],"chance":0.4},{"items":["jawbreaker_sword","jawbreaker_axe","war_drum_staff","jaw_pin","oathbone_scepter"],"chance":0.35},{"items":["adventurer_pack"],"chance":0.2},{"items":["ash_mask","ember_amulet","ember_earring","ash_ring","ash_shoulders","ash_cloak","ash_bracers","ash_gloves","ash_belt","ash_boots"],"chance":0.06}]'::jsonb where monster_kind = 'orc_warlord'`,
    `update spawns set x = -1319, z = 2113, radius = 0 where id = 'valley_ork_grashk'`,
    `update quests set name = 'Løjtnanten på bakken', summary = 'Ulrik vil have løjtnanten Vorgul Halvkæbe nedkæmpet i fortroppens lejr og Grashks krigsordre bragt tilbage.', offer = 'Klanens høvding hedder Grashk. Han mistede kæben til en af vores, for mange år siden, og fik smedet en ny af jern. Han er ikke på bakken mere. Han har sat sin løjtnant til at holde lejren, Vorgul Halvkæbe, og Vorgul følger ham som en hund. Tag folk med. Tag Vorgul, og tag de ordrer, han har på sig. Jeg vil vide, hvor længe vi har, og hvor Grashk er gået hen.', progress = 'Porten i palisaden vender mod syd. Den er lukket, men den har ingen lås. Tag vagterne først, ellers står du med dem i ryggen.', complete = 'Så faldt han. Vælg, hvad du vil have af hans; ingen her vil bære det. Ordren er ridset i skind ... her er skredet, og her er en måne for hver nat, de graver. Der er ikke mange måner tilbage. Og hvad er det for en nøgle? Den er lige så lang som min underarm. Behold den. Den passer til noget, vi ikke har set endnu.', objectives = '[{"type":"kill","monster":"orc_lieutenant","count":1},{"type":"collect","item":"war_order","count":1}]'::jsonb where id = 'karavane_grashk'`,
  ],
  // 40: dyrenes revirer (afsnit 6.156). Uden værdi bliver de ved deres plads.
  [`alter table spawns add column territory jsonb`],
  // 41: brænde til lejrbål (afsnit 6.158) hos dem, der i forvejen sælger fakler.
  [
    `update npcs set shop = shop || '["firewood"]'::jsonb
     where id in ('bertil', 'jeppe', 'torkil', 'lambert') and shop is not null and not shop ? 'firewood'`,
  ],
  // 42: færdigheder, der trænes ved brug (afsnit 6.159), samlet i én kolonne.
  [`alter table characters add column skills jsonb`],
  // 43: dyrenes revirer er lagt om, så de går uden om handelsvejen og goblinernes lejre (afsnit 6.160). De gamle rækker
  // fjernes, og startdata lægger det nye sæt.
  [
    `delete from spawns where id like 'valley\\_vild\\_%'`,
    `delete from content_seeds where kind = 'spawn' and id like 'valley\\_vild\\_%'`,
  ],
  // 44: varulvens skind er blevet sin egen genstand (afsnit 6.163); før delte det id med ulvens.
  [
    `update loot_tables set entries = replace(entries::text, '"wolf_pelt"', '"werewolf_pelt"')::jsonb where monster_kind in ('werewolf', 'rare_werewolf')`,
  ],
  // 45: sjældent og episk udstyr er ikke længere til salg (afsnit 6.165). Varerne fjernes fra butikkerne, og Eira og
  // Eirlin siger det; tingene kommer nu fra tre nye quests i startdata.
  [
    `update npcs set shop_locked = coalesce((select jsonb_agg(e) from jsonb_array_elements(shop_locked) e
       where e ->> 'item' not in ('bone_plate', 'bone_greaves', 'bone_crown', 'ash_crown', 'rimeweave_robe', 'alfsilver_circlet', 'aurora_mantle')), '[]'::jsonb)
     where id in ('eira', 'rolf', 'eirlin') and jsonb_typeof(shop_locked) = 'array'`,
    `update npcs set greeting = replace(greeting, 'Det bedste har jeg kun til venner af lunden.', 'Det bedste er ikke til salg; det syr jeg til venner af lunden.') where id = 'eirlin'`,
    `update quests set
       offer = replace(offer, 'Hans segl vil åbne mine bedste varer for dig.', 'Hans segl vil åbne mit kammer for dig.'),
       complete = replace(complete, 'for dem, der kan læse det. Se mine varer.', 'for dem, der kan læse det. Kom til mig igen, så finder vi ud af, hvad det åbner.')
     where giver = 'eira'`,
  ],
  // 46: de to goblinlejre i grænselandet er rykket sammen, så de slås (afsnit 6.166). Startdata lægger dem igen.
  [
    `delete from spawns where id in ('valley_goblin_graensen_barnas', 'valley_goblin_graensen_humbai')`,
    `delete from content_seeds where kind = 'spawn' and id in ('valley_goblin_graensen_barnas', 'valley_goblin_graensen_humbai')`,
  ],
  // 47: kontoens bankboks og bankørerne (afsnit 6.167).
  [
    `create table account_banks (
      account_id integer primary key references accounts (id) on delete cascade,
      data jsonb not null,
      updated_at timestamptz not null default now()
    )`,
    `alter table npcs add column bank boolean not null default false`,
  ],
  // 48: arsenalet, fire sæt udstyr til niveau 16-30 (afsnit 6.188). Byttelinjerne lægges til de rækker, der findes; nye rækker
  // får dem fra startdata. En række, der allerede har linjen, springes over.
  [
    `update loot_tables set entries = entries || '[{"items":["orcset_sword","orcset_greatsword","orcset_spear","orcset_axe","orcset_axe_offhand","orcset_greataxe","orcset_knife","orcset_knife_offhand","orcset_crossbow","orcset_bow","orcset_wand","orcset_scepter","orcset_staff","orcset_spellbook","orcset_shield","orcset_plate_head","orcset_plate_chest","orcset_plate_legs","orcset_plate_shoulders","orcset_plate_arms","orcset_plate_hands","orcset_plate_waist","orcset_plate_feet","orcset_leather_head","orcset_leather_chest","orcset_leather_legs","orcset_leather_shoulders","orcset_leather_arms","orcset_leather_hands","orcset_leather_waist","orcset_leather_feet","orcset_cloth_head","orcset_cloth_chest","orcset_cloth_legs","orcset_cloth_shoulders","orcset_cloth_arms","orcset_cloth_hands","orcset_cloth_waist","orcset_cloth_feet","orcset_back_might","orcset_face_might","orcset_neck_might","orcset_neck_mind","orcset_ear_might","orcset_ear_mind","orcset_finger_might","orcset_finger_mind"],"chance":0.08}]'::jsonb
      where monster_kind in ('orc_archer', 'orc_ironguard', 'orc_bloodshaman', 'orc_champion') and not entries @> '[{"items":["orcset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["orcset_sword","orcset_greatsword","orcset_spear","orcset_axe","orcset_axe_offhand","orcset_greataxe","orcset_knife","orcset_knife_offhand","orcset_crossbow","orcset_bow","orcset_wand","orcset_scepter","orcset_staff","orcset_spellbook","orcset_shield","orcset_plate_head","orcset_plate_chest","orcset_plate_legs","orcset_plate_shoulders","orcset_plate_arms","orcset_plate_hands","orcset_plate_waist","orcset_plate_feet","orcset_leather_head","orcset_leather_chest","orcset_leather_legs","orcset_leather_shoulders","orcset_leather_arms","orcset_leather_hands","orcset_leather_waist","orcset_leather_feet","orcset_cloth_head","orcset_cloth_chest","orcset_cloth_legs","orcset_cloth_shoulders","orcset_cloth_arms","orcset_cloth_hands","orcset_cloth_waist","orcset_cloth_feet","orcset_back_might","orcset_face_might","orcset_neck_might","orcset_neck_mind","orcset_ear_might","orcset_ear_mind","orcset_finger_might","orcset_finger_mind"],"chance":0.6}]'::jsonb
      where monster_kind in ('rare_orc_archer', 'rare_orc_ironguard', 'rare_orc_bloodshaman', 'rare_orc_champion', 'orc_lieutenant', 'orc_smith', 'orc_matriarch') and not entries @> '[{"items":["orcset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["rimeset_sword","rimeset_greatsword","rimeset_spear","rimeset_axe","rimeset_axe_offhand","rimeset_greataxe","rimeset_knife","rimeset_bow","rimeset_wand","rimeset_plate_head","rimeset_plate_chest","rimeset_plate_legs","rimeset_plate_shoulders","rimeset_plate_arms","rimeset_plate_hands","rimeset_plate_waist","rimeset_plate_feet","rimeset_leather_head","rimeset_leather_chest","rimeset_leather_legs","rimeset_leather_shoulders","rimeset_leather_arms","rimeset_leather_hands","rimeset_leather_waist","rimeset_leather_feet","rimeset_cloth_head","rimeset_cloth_chest","rimeset_cloth_legs","rimeset_cloth_shoulders","rimeset_cloth_arms","rimeset_cloth_hands","rimeset_cloth_waist","rimeset_cloth_feet","rimeset_back_might","rimeset_back_mind","rimeset_ear_might","rimeset_ear_mind","rimeset_finger_mind"],"chance":0.06}]'::jsonb
      where monster_kind in ('frostalf_rimemage', 'frostalf_tidemage', 'frostalf_lightwarden', 'frostalf_judge', 'frost_spirit', 'snowstorm_spirit') and not entries @> '[{"items":["rimeset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["rimeset_sword","rimeset_greatsword","rimeset_spear","rimeset_axe","rimeset_axe_offhand","rimeset_greataxe","rimeset_knife","rimeset_bow","rimeset_wand","rimeset_plate_head","rimeset_plate_chest","rimeset_plate_legs","rimeset_plate_shoulders","rimeset_plate_arms","rimeset_plate_hands","rimeset_plate_waist","rimeset_plate_feet","rimeset_leather_head","rimeset_leather_chest","rimeset_leather_legs","rimeset_leather_shoulders","rimeset_leather_arms","rimeset_leather_hands","rimeset_leather_waist","rimeset_leather_feet","rimeset_cloth_head","rimeset_cloth_chest","rimeset_cloth_legs","rimeset_cloth_shoulders","rimeset_cloth_arms","rimeset_cloth_hands","rimeset_cloth_waist","rimeset_cloth_feet","rimeset_back_might","rimeset_back_mind","rimeset_ear_might","rimeset_ear_mind","rimeset_finger_mind"],"chance":0.6}]'::jsonb
      where monster_kind in ('rare_frost_spirit', 'rare_frost_bear', 'frostalf_warden') and not entries @> '[{"items":["rimeset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["giantset_sword","giantset_greatsword","giantset_spear","giantset_axe","giantset_axe_offhand","giantset_greataxe","giantset_knife","giantset_knife_offhand","giantset_crossbow","giantset_bow","giantset_wand","giantset_scepter","giantset_staff","giantset_spellbook","giantset_shield","giantset_plate_head","giantset_plate_chest","giantset_plate_legs","giantset_plate_shoulders","giantset_plate_arms","giantset_plate_hands","giantset_plate_waist","giantset_plate_feet","giantset_leather_head","giantset_leather_chest","giantset_leather_legs","giantset_leather_shoulders","giantset_leather_arms","giantset_leather_hands","giantset_leather_waist","giantset_leather_feet","giantset_cloth_head","giantset_cloth_chest","giantset_cloth_legs","giantset_cloth_shoulders","giantset_cloth_arms","giantset_cloth_hands","giantset_cloth_waist","giantset_cloth_feet","giantset_back_might","giantset_back_mind","giantset_face_might","giantset_face_mind","giantset_neck_might","giantset_neck_mind","giantset_ear_might","giantset_ear_mind","giantset_finger_might","giantset_finger_mind"],"chance":0.06}]'::jsonb
      where monster_kind in ('ghoul', 'bone_warden', 'bone_choir', 'kin_knight') and not entries @> '[{"items":["giantset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["giantset_sword","giantset_greatsword","giantset_spear","giantset_axe","giantset_axe_offhand","giantset_greataxe","giantset_knife","giantset_knife_offhand","giantset_crossbow","giantset_bow","giantset_wand","giantset_scepter","giantset_staff","giantset_spellbook","giantset_shield","giantset_plate_head","giantset_plate_chest","giantset_plate_legs","giantset_plate_shoulders","giantset_plate_arms","giantset_plate_hands","giantset_plate_waist","giantset_plate_feet","giantset_leather_head","giantset_leather_chest","giantset_leather_legs","giantset_leather_shoulders","giantset_leather_arms","giantset_leather_hands","giantset_leather_waist","giantset_leather_feet","giantset_cloth_head","giantset_cloth_chest","giantset_cloth_legs","giantset_cloth_shoulders","giantset_cloth_arms","giantset_cloth_hands","giantset_cloth_waist","giantset_cloth_feet","giantset_back_might","giantset_back_mind","giantset_face_might","giantset_face_mind","giantset_neck_might","giantset_neck_mind","giantset_ear_might","giantset_ear_mind","giantset_finger_might","giantset_finger_mind"],"chance":0.6}]'::jsonb
      where monster_kind in ('giant_wraith', 'ossuary_colossus', 'renfield_thrall') and not entries @> '[{"items":["giantset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["bloodset_sword","bloodset_greatsword","bloodset_spear","bloodset_axe","bloodset_axe_offhand","bloodset_greataxe","bloodset_knife","bloodset_knife_offhand","bloodset_crossbow","bloodset_bow","bloodset_wand","bloodset_scepter","bloodset_staff","bloodset_spellbook","bloodset_shield","bloodset_plate_head","bloodset_plate_chest","bloodset_plate_legs","bloodset_plate_shoulders","bloodset_plate_arms","bloodset_plate_hands","bloodset_plate_waist","bloodset_plate_feet","bloodset_leather_head","bloodset_leather_chest","bloodset_leather_legs","bloodset_leather_shoulders","bloodset_leather_arms","bloodset_leather_hands","bloodset_leather_waist","bloodset_leather_feet","bloodset_cloth_head","bloodset_cloth_chest","bloodset_cloth_legs","bloodset_cloth_shoulders","bloodset_cloth_arms","bloodset_cloth_hands","bloodset_cloth_waist","bloodset_cloth_feet","bloodset_back_might","bloodset_back_mind","bloodset_face_might","bloodset_face_mind","bloodset_neck_might","bloodset_neck_mind","bloodset_ear_might","bloodset_ear_mind","bloodset_finger_might","bloodset_finger_mind"],"chance":0.03}]'::jsonb
      where monster_kind in ('kin_knight') and not entries @> '[{"items":["bloodset_sword"]}]'::jsonb`,
    `update loot_tables set entries = entries || '[{"items":["bloodset_sword","bloodset_greatsword","bloodset_spear","bloodset_axe","bloodset_axe_offhand","bloodset_greataxe","bloodset_knife","bloodset_knife_offhand","bloodset_crossbow","bloodset_bow","bloodset_wand","bloodset_scepter","bloodset_staff","bloodset_spellbook","bloodset_shield","bloodset_plate_head","bloodset_plate_chest","bloodset_plate_legs","bloodset_plate_shoulders","bloodset_plate_arms","bloodset_plate_hands","bloodset_plate_waist","bloodset_plate_feet","bloodset_leather_head","bloodset_leather_chest","bloodset_leather_legs","bloodset_leather_shoulders","bloodset_leather_arms","bloodset_leather_hands","bloodset_leather_waist","bloodset_leather_feet","bloodset_cloth_head","bloodset_cloth_chest","bloodset_cloth_legs","bloodset_cloth_shoulders","bloodset_cloth_arms","bloodset_cloth_hands","bloodset_cloth_waist","bloodset_cloth_feet","bloodset_back_might","bloodset_back_mind","bloodset_face_might","bloodset_face_mind","bloodset_neck_might","bloodset_neck_mind","bloodset_ear_might","bloodset_ear_mind","bloodset_finger_might","bloodset_finger_mind"],"chance":0.5}]'::jsonb
      where monster_kind in ('the_warden', 'ossuary_colossus', 'progenitor') and not entries @> '[{"items":["bloodset_sword"]}]'::jsonb`,
  ],
  // 49: munkene i krypten under klosteret har fået egne modeller (afsnit 6.190). Kun rækker, der stadig har den lånte.
  [
    `update monsters set model = 'monk_brother' where id = 'silent_brother' and model = 'zombie'`,
    `update monsters set model = 'monk_whisper' where id = 'nameless_whisper' and model = 'skeleton_mage'`,
    `update monsters set model = 'monk_chained' where id = 'chained_brother' and model = 'skeleton_warrior'`,
    `update monsters set model = 'monk_scribe', scale = null where id = 'scribe_spirit' and model = 'giant_wraith'`,
    `update monsters set model = 'monk_last_scribe' where id = 'last_scribe' and model = 'giant_wraith'`,
  ],
  // 50: ligene i krypten under klosteret har fået egne modeller (afsnit 6.192). Kun rækker, der stadig har den lånte.
  [
    `update monsters set model = 'corpse_nameless' where id = 'nameless_dead' and model = 'zombie'`,
    `update monsters set model = 'corpse_gatherer' where id = 'bone_gatherer' and model = 'ghoul'`,
    `update monsters set model = 'corpse_called' where id = 'called_dead' and model = 'skeleton_minion'`,
  ],
  // 51: kongen og hans hird i krypten har fået egne modeller (afsnit 6.193). Kun rækker, der stadig har den lånte.
  [
    `update monsters set model = 'warrior_hird' where id = 'kings_hird' and model = 'skeleton_warrior'`,
    `update monsters set model = 'warrior_king' where id = 'nameless_king' and model = 'skeleton_warrior'`,
  ],
  // 52: kryptens sidste tre lånte modeller er skiftet ud (afsnit 6.194). Kun rækker, der stadig har den lånte.
  [
    `update monsters set model = 'keeper_listener' where id = 'the_listener' and model = 'skeleton_warrior'`,
    `update monsters set model = 'keeper_bones' where id = 'bone_scribe' and model = 'skeleton_mage'`,
    `update monsters set model = 'keeper_cellar' where id = 'cellar_master' and model = 'jailer'`,
  ],
  // 53: Den sidste skriver bærer Navnebogen for den, der følger Lamberts quests (afsnit 6.195). Questene selv kommer fra startdata.
  [
    `update loot_tables set entries = entries || '[{"items":["name_book"],"chance":1,"requires":[{"type":"quest","quest":"krypten_aander"},{"type":"quest_not","quest":"krypten_skriver"}]}]'::jsonb
      where monster_kind = 'last_scribe' and not entries @> '[{"items":["name_book"]}]'::jsonb`,
  ],
];

const json = (v: unknown) => JSON.stringify(v);
const jsonb = (v: unknown) => (v === undefined ? null : json(v));

async function seedContent(tx: Tx) {
  const content = defaultContent();
  content.npcs = content.npcs.filter((n) => V1_NPCS.includes(n.id));
  content.quests = content.quests.filter((q) => V1_QUESTS.includes(q.id));
  content.loot = content.loot.filter((l) => V1_KINDS.includes(l.kind));
  content.gear = content.gear.filter((g) => V1_KINDS.includes(g.kind));
  for (const n of content.npcs) {
    await tx`
      insert into npcs (id, name, title, model, x, z, rot_y, greeting, equipment, shop)
      values (${n.id}, ${n.name}, ${n.title}, ${n.model}, ${n.x}, ${n.z}, ${n.rotY}, ${n.greeting},
              ${json(n.equipment)}::text::jsonb, ${n.shop ? json(n.shop) : null}::text::jsonb)`;
  }
  // I rækkefølge, så en quest kan kræve en tidligere.
  for (const [position, q] of content.quests.entries()) {
    await tx`
      insert into quests (id, position, name, giver, min_level, requires, summary, offer, progress, complete, objectives, rewards)
      values (${q.id}, ${position}, ${q.name}, ${q.giver}, ${q.level}, ${q.requires ?? null}, ${q.summary}, ${q.offer},
              ${q.progress}, ${q.complete}, ${json(q.objectives)}::text::jsonb, ${json(q.rewards)}::text::jsonb)`;
  }
  for (const l of content.loot) {
    await tx`
      insert into loot_tables (monster_kind, gold_min, gold_max, entries)
      values (${l.kind}, ${l.gold[0]}, ${l.gold[1]}, ${json(l.entries)}::text::jsonb)`;
  }
  for (const g of content.gear) {
    await tx`
      insert into monster_gear (monster_kind, slot, chance, items)
      values (${g.kind}, ${g.slot}, ${g.chance}, ${json(g.items)}::text::jsonb)`;
  }
}

/**
 * Lægger startdata, der er kommet til i koden siden databasen blev oprettet
 * (nye NPC'er, quests, porte og bytte). Hver række lægges kun én gang (se
 * content_seeds), så det man selv har ændret eller slettet, bliver ved at gælde.
 */
export async function seedMissingContent(sql: Sql) {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK_ID})`;
    const seen = new Set(
      (await tx<{ kind: string; id: string }[]>`select kind, id from content_seeds`).map((r) => `${r.kind}/${r.id}`),
    );
    const content = defaultContent();
    const added: string[] = [];
    const fresh = async (kind: string, id: string, insert: () => Promise<unknown>) => {
      if (seen.has(`${kind}/${id}`)) return;
      await insert();
      await tx`insert into content_seeds (kind, id) values (${kind}, ${id}) on conflict do nothing`;
      added.push(`${kind} ${id}`);
    };
    for (const m of content.monsters) {
      await fresh("monster", m.kind, () => tx`
        insert into monsters (id, name, faction, level, max_hp, damage_min, damage_max, attack_range, attack_interval, aggro_radius, xp,
                              attack_animation, projectile, model, scale, social_radius, elite, rare, drop_boost, respawn, rare_variant, rare_chance,
                              classes, roam, speed, on_hit, leech, models, traits)
        values (${m.kind}, ${m.name}, ${m.faction}, ${m.level}, ${m.maxHp}, ${m.damage[0]}, ${m.damage[1]}, ${m.attackRange}, ${m.attackInterval},
                ${m.aggroRadius}, ${m.xp}, ${m.attackAnimation}, ${m.projectile ?? null}, ${m.model ?? null}, ${m.scale ?? null},
                ${m.socialRadius ?? null}, ${m.elite === true}, ${m.rare === true}, ${m.dropBoost ?? null}, ${m.respawn ?? null},
                ${m.rareVariant ?? null}, ${m.rareChance ?? null}, ${jsonb(m.classes)}::text::jsonb, ${m.roam ?? null}, ${m.speed ?? null}, ${jsonb(m.onHit)}::text::jsonb, ${m.leech ?? null}, ${jsonb(m.models)}::text::jsonb, ${jsonb(m.traits)}::text::jsonb)
        on conflict do nothing`);
    }
    for (const n of content.npcs) {
      await fresh("npc", n.id, () => tx`
        insert into npcs (id, name, title, model, x, z, rot_y, greeting, equipment, shop, requires, shop_locked, trainer, zone, faction, guard, bank)
        values (${n.id}, ${n.name}, ${n.title}, ${n.model}, ${n.x}, ${n.z}, ${n.rotY}, ${n.greeting},
                ${json(n.equipment)}::text::jsonb, ${jsonb(n.shop)}::text::jsonb, ${jsonb(n.requires)}::text::jsonb,
                ${jsonb(n.shopLocked)}::text::jsonb, ${n.trainer === true}, ${n.zone ?? null}, ${n.faction ?? null}, ${n.guard ?? null}, ${n.bank === true})
        on conflict do nothing`);
    }
    for (const sp of content.spawns) {
      await fresh("spawn", sp.id, () => tx`
        insert into spawns (id, zone, x, z, radius, mode, members, max, respawn, jitter, enabled, active, territory)
        values (${sp.id}, ${sp.zone}, ${sp.x}, ${sp.z}, ${sp.radius}, ${sp.mode}, ${json(sp.members)}::text::jsonb,
                ${sp.max}, ${sp.respawn ?? null}, ${sp.jitter}, ${sp.enabled}, ${jsonb(sp.when)}::text::jsonb, ${jsonb(sp.territory)}::text::jsonb)
        on conflict do nothing`);
    }
    for (const q of content.quests) {
      await fresh("quest", q.id, async () => {
        const [row] = await tx<{ next: number }[]>`select coalesce(max(position), -1) + 1 as next from quests`;
        await tx`
          insert into quests (id, position, name, giver, min_level, requires, requirements, summary, offer, progress, complete, objectives, rewards)
          values (${q.id}, ${row!.next}, ${q.name}, ${q.giver}, ${q.level}, ${q.requires ?? null}, ${jsonb(q.requirements)}::text::jsonb,
                  ${q.summary}, ${q.offer}, ${q.progress}, ${q.complete}, ${json(q.objectives)}::text::jsonb, ${json(q.rewards)}::text::jsonb)
          on conflict do nothing`;
      });
    }
    for (const g of content.gates) {
      await fresh("gate", g.id, () => tx`
        insert into gates (id, name, zone, x, z, to_zone, to_x, to_z, to_rot_y, requires, locked)
        values (${g.id}, ${g.name}, ${g.zone ?? "start"}, ${g.x}, ${g.z}, ${g.toZone ?? null}, ${g.toX}, ${g.toZ}, ${g.toRotY}, ${json(g.requires)}::text::jsonb, ${g.locked})
        on conflict do nothing`);
    }
    for (const l of content.loot) {
      await fresh("loot", l.kind, () => tx`
        insert into loot_tables (monster_kind, gold_min, gold_max, entries)
        values (${l.kind}, ${l.gold[0]}, ${l.gold[1]}, ${json(l.entries)}::text::jsonb)
        on conflict do nothing`);
    }
    for (const g of content.gear) {
      await fresh("gear", `${g.kind}:${g.slot}`, () => tx`
        insert into monster_gear (monster_kind, slot, chance, items)
        values (${g.kind}, ${g.slot}, ${g.chance}, ${json(g.items)}::text::jsonb)
        on conflict do nothing`);
    }
    if (added.length > 0) console.log(`[db] Nyt startindhold lagt i databasen: ${added.join(", ")}`);
  });
}

/** Vilkårligt, men fast nummer til den lås, der sikrer at kun én proces migrerer ad gangen. */
const MIGRATION_LOCK_ID = 7_261_001;

interface CharacterRow {
  id: number;
  account_id: number;
  name: string;
  model: string;
  zone: string;
  x: number | null;
  y: number | null;
  z: number | null;
  rot_y: number | null;
  level: number;
  xp: number;
  inventory: InventoryData | null;
  quests: QuestLogData | null;
  attributes: Attributes | null;
  spec: string | null;
  action_bar: Array<string | null> | null;
  factions: Record<string, number> | null;
  house: HouseData | null;
  respawn_point: string | null;
  skills: Skills | null;
  appearance: unknown;
  last_played_at: Date | null;
}

function toCharacter(row: CharacterRow): CharacterRecord {
  const hasPosition = row.x !== null && row.y !== null && row.z !== null && row.rot_y !== null;
  return {
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    model: isCharacterModel(row.model) ? row.model : "knight",
    appearance: sanitizeAppearance(row.appearance),
    position: hasPosition ? { zone: row.zone, x: row.x!, y: row.y!, z: row.z!, rotY: row.rot_y! } : null,
    level: row.level,
    xp: row.xp,
    inventory: row.inventory,
    quests: row.quests,
    attributes: row.attributes,
    spec: row.spec,
    actionBar: row.action_bar,
    factions: row.factions,
    house: row.house,
    respawnPoint: row.respawn_point,
    skills: row.skills,
    lastPlayedAt: row.last_played_at,
  };
}

export class PostgresStore implements Store {
  readonly kind = "postgres";

  private constructor(private readonly sql: Sql) {}

  /** Forbinder og kører manglende migrationer. */
  static async connect(url: string): Promise<PostgresStore> {
    const sql = postgres(url, { max: 5, onnotice: () => {} });
    await migrate(sql);
    await seedMissingContent(sql);
    return new PostgresStore(sql);
  }

  async createAccount(username: string, passwordHash: string): Promise<AccountRecord | null> {
    const [row] = await this.sql<{ id: number }[]>`
      insert into accounts (username, password_hash) values (${username}, ${passwordHash})
      on conflict do nothing
      returning id`;
    return row ? { id: row.id, username, passwordHash } : null;
  }

  async findAccountByUsername(username: string): Promise<AccountRecord | null> {
    const [row] = await this.sql<{ id: number; username: string; password_hash: string }[]>`
      select id, username, password_hash from accounts where lower(username) = lower(${username})`;
    return row ? { id: row.id, username: row.username, passwordHash: row.password_hash } : null;
  }

  async createSession(tokenHash: string, accountId: number, expiresAt: Date) {
    await this.sql`
      insert into sessions (token_hash, account_id, expires_at) values (${tokenHash}, ${accountId}, ${expiresAt})`;
  }

  async findSession(tokenHash: string): Promise<SessionRecord | null> {
    const [row] = await this.sql<{ account_id: number; username: string; expires_at: Date }[]>`
      select s.account_id, a.username, s.expires_at
      from sessions s join accounts a on a.id = s.account_id
      where s.token_hash = ${tokenHash} and s.expires_at > now()`;
    return row ? { accountId: row.account_id, username: row.username, expiresAt: row.expires_at } : null;
  }

  async deleteSession(tokenHash: string) {
    await this.sql`delete from sessions where token_hash = ${tokenHash}`;
  }

  async deleteExpiredSessions() {
    await this.sql`delete from sessions where expires_at <= now()`;
  }

  async listCharacters(accountId: number) {
    const rows = await this.sql<CharacterRow[]>`
      select * from characters where account_id = ${accountId} order by id`;
    return rows.map(toCharacter);
  }

  async getCharacter(accountId: number, characterId: number) {
    const [row] = await this.sql<CharacterRow[]>`
      select * from characters where id = ${characterId} and account_id = ${accountId}`;
    return row ? toCharacter(row) : null;
  }

  async createCharacter(
    accountId: number,
    name: string,
    model: CharacterModel,
    appearance: Appearance | null,
    maxPerAccount: number,
  ): Promise<CreateCharacterResult> {
    return this.sql.begin(async (tx) => {
      // Låser kontoen, så to samtidige oprettelser ikke kan snyde sig over grænsen.
      await tx`select id from accounts where id = ${accountId} for update`;
      const [counted] = await tx<{ count: number }[]>`
        select count(*)::int as count from characters where account_id = ${accountId}`;
      if ((counted?.count ?? 0) >= maxPerAccount) return { ok: false, reason: "limit_reached" } as const;
      const [row] = await tx<CharacterRow[]>`
        insert into characters (account_id, name, model, appearance)
        values (${accountId}, ${name}, ${model}, ${appearance ? JSON.stringify(appearance) : null}::text::jsonb)
        on conflict do nothing
        returning *`;
      if (!row) return { ok: false, reason: "name_taken" } as const;
      return { ok: true, character: toCharacter(row) } as const;
    });
  }

  async deleteCharacter(accountId: number, characterId: number) {
    const result = await this.sql`
      delete from characters where id = ${characterId} and account_id = ${accountId}`;
    return result.count > 0;
  }

  async loadBank(accountId: number): Promise<unknown | null> {
    const [r] = await this.sql<{ data: unknown }[]>`select data from account_banks where account_id = ${accountId}`;
    return r?.data ?? null;
  }

  async saveCharacters(updates: CharacterProgress[], banks: readonly BankRecord[] = []) {
    if (banks.length === 0) return this.updateCharacters(this.sql, updates);
    await this.sql.begin(async (tx) => {
      await this.updateCharacters(tx, updates);
      for (const b of banks)
        await tx`
          insert into account_banks (account_id, data) values (${b.accountId}, ${JSON.stringify(b.data)}::text::jsonb)
          on conflict (account_id) do update set data = excluded.data, updated_at = now()`;
    });
  }

  private async updateCharacters(sql: Sql | Tx, updates: CharacterProgress[]) {
    if (updates.length === 0) return;
    const col = <T>(pick: (u: CharacterProgress) => T) => updates.map(pick);
    await sql`
      update characters c set
        zone = u.zone, x = u.x, y = u.y, z = u.z, rot_y = u.rot_y,
        level = u.level, xp = u.xp, inventory = u.inventory::jsonb,
        quests = u.quests::jsonb, attributes = u.attributes::jsonb, spec = nullif(u.spec, ''), action_bar = u.action_bar::jsonb, factions = u.factions::jsonb, house = u.house::jsonb, respawn_point = nullif(u.respawn_point, ''), skills = u.skills::jsonb, last_played_at = now()
      from unnest(
        ${col((u) => u.id)}::int[],
        ${col((u) => u.position.zone)}::text[],
        ${col((u) => u.position.x)}::float8[],
        ${col((u) => u.position.y)}::float8[],
        ${col((u) => u.position.z)}::float8[],
        ${col((u) => u.position.rotY)}::float8[],
        ${col((u) => u.level)}::int[],
        ${col((u) => u.xp)}::int[],
        ${col((u) => JSON.stringify(u.inventory))}::text[],
        ${col((u) => JSON.stringify(u.quests))}::text[],
        ${col((u) => JSON.stringify(u.attributes))}::text[],
        ${col((u) => u.spec ?? "")}::text[],
        ${col((u) => JSON.stringify(u.actionBar))}::text[],
        ${col((u) => JSON.stringify(u.factions))}::text[],
        ${col((u) => JSON.stringify(u.house))}::text[],
        ${col((u) => u.respawnPoint ?? "")}::text[],
        ${col((u) => JSON.stringify(u.skills))}::text[]
      ) as u (id, zone, x, y, z, rot_y, level, xp, inventory, quests, attributes, spec, action_bar, factions, house, respawn_point, skills)
      where c.id = u.id`;
  }

  async listWorldSessions(): Promise<WorldSessionRecord[]> {
    const rows = await this.sql<{ id: number; label: string; created_at: Date; updated_at: Date }[]>`
      select id, label, created_at, updated_at from world_sessions order by id desc`;
    return rows.map((r) => ({ id: r.id, label: r.label, createdAt: r.created_at, updatedAt: r.updated_at }));
  }

  async createWorldSession(label: string): Promise<WorldSessionRecord> {
    const [r] = await this.sql<{ id: number; label: string; created_at: Date; updated_at: Date }[]>`
      insert into world_sessions (label) values (${label}) returning id, label, created_at, updated_at`;
    return { id: r!.id, label: r!.label, createdAt: r!.created_at, updatedAt: r!.updated_at };
  }

  async loadWorldState(sessionId: number): Promise<unknown | null> {
    const [r] = await this.sql<{ state: unknown }[]>`select state from world_state where session_id = ${sessionId}`;
    return r?.state ?? null;
  }

  async saveWorldState(sessionId: number, state: unknown): Promise<void> {
    await this.sql`
      insert into world_state (session_id, state) values (${sessionId}, ${JSON.stringify(state)}::text::jsonb)
      on conflict (session_id) do update set state = excluded.state`;
    await this.sql`update world_sessions set updated_at = now() where id = ${sessionId}`;
  }

  async saveGmRun(sessionId: number, reason: string, content: unknown): Promise<void> {
    await this.sql`insert into gm_runs (session_id, reason, content) values (${sessionId}, ${reason}, ${JSON.stringify(content)}::text::jsonb)`;
  }

  async markGmRunUndone(id: number): Promise<void> {
    await this.sql`update gm_runs set content = jsonb_set(coalesce(content, '{}'::jsonb), '{undone}', 'true'::jsonb) where id = ${id}`;
  }

  async listGmRuns(): Promise<GmRunRecord[]> {
    const rows = await this.sql<{ id: number; session_id: number; created_at: Date; reason: string; content: unknown }[]>`
      select id, session_id, created_at, reason, content from gm_runs order by id`;
    return rows.map((r) => ({ id: r.id, sessionId: r.session_id, at: r.created_at, reason: r.reason, content: r.content }));
  }

  async loadContent(): Promise<RawContent> {
    const [monsters, npcs, quests, gates, loot, gear, spawns] = await Promise.all([
      this.sql<Record<string, unknown>[]>`select * from monsters order by level, id`,
      this.sql<Record<string, unknown>[]>`select * from npcs order by id`,
      this.sql<Record<string, unknown>[]>`select * from quests order by position, id`,
      this.sql<Record<string, unknown>[]>`select * from gates order by id`,
      this.sql<Record<string, unknown>[]>`select * from loot_tables order by monster_kind`,
      this.sql<Record<string, unknown>[]>`select * from monster_gear order by monster_kind, slot`,
      this.sql<Record<string, unknown>[]>`select * from spawns order by zone, id`,
    ]);
    return {
      monsters: monsters.map((r) => ({
        kind: r.id,
        name: r.name,
        faction: r.faction,
        level: r.level,
        maxHp: r.max_hp,
        damage: [r.damage_min, r.damage_max],
        attackRange: r.attack_range,
        attackInterval: r.attack_interval,
        aggroRadius: r.aggro_radius,
        xp: r.xp,
        attackAnimation: r.attack_animation,
        projectile: r.projectile ?? undefined,
        model: r.model ?? undefined,
        scale: r.scale ?? undefined,
        socialRadius: r.social_radius ?? undefined,
        elite: r.elite === true ? true : undefined,
        rare: r.rare === true ? true : undefined,
        dropBoost: r.drop_boost ?? undefined,
        respawn: r.respawn ?? undefined,
        rareVariant: r.rare_variant ?? undefined,
        rareChance: r.rare_chance ?? undefined,
        classes: r.classes ?? undefined,
        roam: r.roam ?? undefined,
        speed: r.speed ?? undefined,
        onHit: r.on_hit ?? undefined,
        leech: r.leech ?? undefined,
        models: r.models ?? undefined,
        traits: r.traits ?? undefined,
      })),
      npcs: npcs.map((r) => ({
        ...r,
        rotY: r.rot_y,
        shop: r.shop ?? undefined,
        shopLocked: r.shop_locked ?? undefined,
        requires: r.requires ?? undefined,
        trainer: r.trainer === true ? true : undefined,
        bank: r.bank === true ? true : undefined,
        zone: r.zone ?? undefined,
        faction: r.faction ?? undefined,
        guard: r.guard ?? undefined,
      })),
      quests: quests.map((r) => ({
        ...r,
        level: r.min_level,
        requires: r.requires ?? undefined,
        requirements: r.requirements ?? undefined,
      })),
      gates: gates.map((r) => ({ id: r.id, name: r.name, zone: r.zone ?? undefined, x: r.x, z: r.z, toZone: r.to_zone ?? undefined, toX: r.to_x, toZ: r.to_z, toRotY: r.to_rot_y, requires: r.requires, locked: r.locked })),
      loot: loot.map((r) => ({ kind: r.monster_kind, gold: [r.gold_min, r.gold_max], entries: r.entries })),
      gear: gear.map((r) => ({ kind: r.monster_kind, slot: r.slot, chance: r.chance, items: r.items })),
      spawns: spawns.map((r) => ({ ...r, respawn: r.respawn ?? undefined, when: r.active ?? undefined, territory: r.territory ?? undefined })),
    };
  }

  async close() {
    await this.sql.end({ timeout: 5 });
  }
}

async function migrate(sql: Sql) {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK_ID})`;
    await tx`create table if not exists schema_migrations (
      version int primary key,
      applied_at timestamptz not null default now()
    )`;
    const done = new Set((await tx<{ version: number }[]>`select version from schema_migrations`).map((r) => r.version));
    for (const [index, migration] of MIGRATIONS.entries()) {
      const version = index + 1;
      if (done.has(version)) continue;
      if (typeof migration === "function") await migration(tx);
      else for (const statement of migration) await tx.unsafe(statement);
      await tx`insert into schema_migrations (version) values (${version})`;
      console.log(`[db] Migration ${version} kørt`);
    }
  });
}
