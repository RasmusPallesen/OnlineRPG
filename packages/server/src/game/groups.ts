import { GROUP_MAX_SIZE } from "@onlinerpg/shared";

/** Hvor længe en invitation gælder (sekunder). */
export const INVITE_SECONDS = 60;

interface Group {
  id: number;
  leader: string;
  members: string[];
}

interface Invite {
  from: string;
  expiresAt: number;
}

/**
 * Grupper af spillere (op til GROUP_MAX_SIZE). Alt er nøglet på sessionId, og
 * metoderne returnerer en fejltekst (til spilleren) eller null. Kender ikke til
 * netværk; rummet sender beskeder og snapshots.
 */
export class Groups {
  private readonly groups = new Map<number, Group>();
  private readonly of = new Map<string, number>();
  private readonly invites = new Map<string, Invite>();
  private nextId = 1;

  constructor(private readonly now: () => number = () => Date.now() / 1000) {}

  groupOf(session: string): Group | undefined {
    const id = this.of.get(session);
    return id === undefined ? undefined : this.groups.get(id);
  }

  /** Medlemmerne af ens gruppe (tom hvis man ikke er i en). */
  membersOf(session: string): string[] {
    return [...(this.groupOf(session)?.members ?? [])];
  }

  isLeader(session: string): boolean {
    return this.groupOf(session)?.leader === session;
  }

  /** Inviterer `target`. Kun lederen (eller en uden gruppe) kan invitere. */
  invite(from: string, target: string): string | null {
    if (from === target) return "Du kan ikke invitere dig selv.";
    const group = this.groupOf(from);
    if (group && group.leader !== from) return "Kun gruppens leder kan invitere.";
    if (group && group.members.length >= GROUP_MAX_SIZE) return `Gruppen er fuld (højst ${GROUP_MAX_SIZE}).`;
    if (this.groupOf(target)) return "Spilleren er allerede i en gruppe.";
    this.invites.set(target, { from, expiresAt: this.now() + INVITE_SECONDS });
    return null;
  }

  /** Hvem har inviteret `target` (hvis invitationen gælder endnu)? */
  pendingFrom(target: string): string | null {
    const inv = this.invites.get(target);
    if (!inv) return null;
    if (inv.expiresAt < this.now()) {
      this.invites.delete(target);
      return null;
    }
    return inv.from;
  }

  /** Tager imod invitationen. Returnerer fejltekst eller null (og gruppen er så oprettet/udvidet). */
  accept(target: string): string | null {
    const from = this.pendingFrom(target);
    if (!from) return "Du har ingen invitation.";
    this.invites.delete(target);
    if (this.groupOf(target)) return "Du er allerede i en gruppe.";
    let group = this.groupOf(from);
    if (!group) {
      group = { id: this.nextId++, leader: from, members: [from] };
      this.groups.set(group.id, group);
      this.of.set(from, group.id);
    }
    if (group.leader !== from && !group.members.includes(from)) return "Invitationen gælder ikke længere.";
    if (group.members.length >= GROUP_MAX_SIZE) return "Gruppen er fuld.";
    group.members.push(target);
    this.of.set(target, group.id);
    return null;
  }

  decline(target: string): string | null {
    const from = this.pendingFrom(target);
    if (!from) return "Du har ingen invitation.";
    this.invites.delete(target);
    return null;
  }

  /**
   * Forlader gruppen (eller bliver smidt ud). Returnerer de tilbageværende
   * medlemmer (tom hvis gruppen er opløst, fordi der kun var én tilbage).
   */
  leave(session: string): { remaining: string[]; disbanded: string[] } {
    this.invites.delete(session);
    for (const [target, inv] of this.invites) if (inv.from === session && !this.groupOf(session)) this.invites.delete(target);
    const group = this.groupOf(session);
    this.of.delete(session);
    if (!group) return { remaining: [], disbanded: [] };
    group.members = group.members.filter((m) => m !== session);
    if (group.members.length <= 1) {
      for (const m of group.members) this.of.delete(m);
      this.groups.delete(group.id);
      return { remaining: [], disbanded: group.members };
    }
    if (group.leader === session) group.leader = group.members[0]!;
    return { remaining: [...group.members], disbanded: [] };
  }

  /** Lederen overdrager lederskabet til et andet medlem. */
  promote(leader: string, target: string): string | null {
    const group = this.groupOf(leader);
    if (!group) return "Du er ikke i en gruppe.";
    if (group.leader !== leader) return "Kun gruppens leder kan overdrage lederskabet.";
    if (leader === target) return "Du er allerede leder.";
    if (!group.members.includes(target)) return "Spilleren er ikke i din gruppe.";
    group.leader = target;
    return null;
  }

  /** Lederen smider en anden i gruppen ud. */
  kick(leader: string, target: string): string | null {
    const group = this.groupOf(leader);
    if (!group) return "Du er ikke i en gruppe.";
    if (group.leader !== leader) return "Kun gruppens leder kan smide ud.";
    if (leader === target) return "Brug /leave for at forlade gruppen.";
    if (!group.members.includes(target)) return "Spilleren er ikke i din gruppe.";
    return null;
  }
}
