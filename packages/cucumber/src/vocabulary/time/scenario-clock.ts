/** The instant each scenario's instants start from, held by its World. */
export class ScenarioClock {
  private readonly nows = new WeakMap<object, Date>();

  /** Called before each step: only the first step of a scenario fixes its now. */
  stamp(world: unknown): void {
    if (isObject(world) && !this.nows.has(world)) this.nows.set(world, new Date());
  }

  nowOf(world: unknown): Date {
    if (!isObject(world)) return new Date();
    this.stamp(world);
    return this.nows.get(world) as Date;
  }
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}
