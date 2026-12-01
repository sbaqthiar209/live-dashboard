/** Fixed-capacity FIFO. Writes are constant time and memory never grows past capacity. */
export class RingBuffer<T> {
  private items: (T | undefined)[];
  private head = 0;
  private count = 0;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError('Capacity must be a positive integer');
    }
    this.items = new Array<T | undefined>(capacity);
  }

  get size(): number {
    return this.count;
  }

  get capacity(): number {
    return this.items.length;
  }

  /** Adds an item and returns the one it displaced, if the buffer was full. */
  push(item: T): T | undefined {
    const evicted = this.count === this.capacity ? this.shift() : undefined;
    this.items[(this.head + this.count) % this.capacity] = item;
    this.count += 1;
    return evicted;
  }

  /** Removes and returns the oldest item. */
  shift(): T | undefined {
    if (this.count === 0) return undefined;
    const item = this.items[this.head];
    this.items[this.head] = undefined;
    this.head = (this.head + 1) % this.capacity;
    this.count -= 1;
    return item;
  }

  toArrayNewestFirst(): T[] {
    const result: T[] = [];
    for (let i = this.count - 1; i >= 0; i -= 1) {
      result.push(this.items[(this.head + i) % this.capacity] as T);
    }
    return result;
  }

  /** Changes capacity, keeping the newest items. Returns what no longer fits. */
  resize(capacity: number): T[] {
    const next = new RingBuffer<T>(capacity);
    const dropped: T[] = [];
    for (let item = this.shift(); item !== undefined; item = this.shift()) {
      const evicted = next.push(item);
      if (evicted !== undefined) dropped.push(evicted);
    }
    this.items = next.items;
    this.head = next.head;
    this.count = next.count;
    return dropped;
  }
}
