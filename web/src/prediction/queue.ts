// A single timer holds the newest request or the continuation of a live
// generator. Replacing it releases the old clone at a slice boundary.
export class PredictionQueue {
  economy = false;
  private timer?: ReturnType<typeof setTimeout>;
  private last = -Infinity;
  private cost = 0;
  get busy() {
    return this.timer !== undefined;
  }
  get interval() {
    return this.economy ? 200 : Math.max(100, Math.min(200, this.cost * 2));
  }
  cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
  run<T>(make: () => Generator<void, T>, done: (value: T, ms: number) => void, immediate = false) {
    this.cancel();
    const wait = immediate ? 0 : Math.max(0, this.last + this.interval - performance.now());
    this.timer = setTimeout(() => {
      this.last = performance.now();
      const job = make();
      const slice = () => {
        const result = job.next();
        if (!result.done) {
          this.timer = setTimeout(slice, 0);
          return;
        }
        this.timer = undefined;
        const ms = performance.now() - this.last;
        this.cost = 0.7 * this.cost + 0.3 * ms;
        done(result.value, ms);
      };
      slice();
    }, wait);
  }
}
