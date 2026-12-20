/** One failed durable receipt must not starve unrelated receipts. Never acknowledge here. */
export async function drainIncomingDeliveries<T>(
  deliveries: readonly T[],
  receive: (delivery: T) => Promise<void>,
  active: () => boolean,
): Promise<number> {
  let failed = 0;
  for (const delivery of deliveries) {
    if (!active()) break;
    try {
      await receive(delivery);
    } catch {
      if (!active()) break;
      failed++;
    }
  }
  return failed;
}
