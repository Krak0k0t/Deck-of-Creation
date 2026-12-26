/** Named resource pools per owner. Heroes declare which pools they use. */
export interface ResourceDefinition {
  id: string;
  /** i18n key stem: `resource.<id>` and `resource.<id>.hint`. */
  icon: 'energy' | 'essence' | 'generic';
  max: number;
  initial: number;
  refillEachTurn: boolean;
}

export interface ResourcePool extends ResourceDefinition {
  current: number;
}

export type ResourceCost = Record<string, number>;

export class ResourceSystem {
  private readonly pools = new Map<string, ResourcePool[]>();

  register(ownerId: string, definitions: ResourceDefinition[]) {
    this.pools.set(
      ownerId,
      definitions.map((definition) => ({ ...definition, current: Math.min(definition.initial, definition.max) })),
    );
  }

  list(ownerId: string): readonly ResourcePool[] {
    return this.pools.get(ownerId) ?? [];
  }

  get(ownerId: string, resourceId: string) {
    return this.pools.get(ownerId)?.find((pool) => pool.id === resourceId);
  }

  canAfford(ownerId: string, cost: ResourceCost) {
    return Object.entries(cost).every(([id, amount]) => (this.get(ownerId, id)?.current ?? 0) >= amount);
  }

  spend(ownerId: string, cost: ResourceCost): boolean {
    if (!this.canAfford(ownerId, cost)) return false;
    for (const [id, amount] of Object.entries(cost)) this.get(ownerId, id)!.current -= amount;
    return true;
  }

  gain(ownerId: string, resourceId: string, amount: number) {
    const pool = this.get(ownerId, resourceId);
    if (pool) pool.current = Math.max(0, Math.min(pool.max, pool.current + amount));
  }

  set(ownerId: string, resourceId: string, value: number) {
    const pool = this.get(ownerId, resourceId);
    if (pool) pool.current = Math.max(0, Math.min(pool.max, value));
  }

  startTurn(ownerId: string) {
    for (const pool of this.pools.get(ownerId) ?? []) {
      if (pool.refillEachTurn) pool.current = pool.max;
    }
  }
}
