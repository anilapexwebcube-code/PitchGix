/** Mailboxes the engine handles at the same time. They mostly wait for mail servers. */
export const PARALLEL = Math.max(1, Number(process.env.ENGINE_PARALLEL) || 8);

/** Runs `work` for every item, `n` at a time. It starts no new item once `go()` is false. `work` handles its own errors. */
export async function parallel<T>(items: readonly T[], n: number, work: (item: T) => Promise<unknown>, go: () => boolean = () => true): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length && go()) await work(items[next++]);
  }));
}
