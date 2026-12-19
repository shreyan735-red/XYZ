// Fixed-step accumulator. Real frame time -> whole physics steps.
// If a frame needs more than maxSteps, the surplus time is dropped: slow phones
// get slow motion instead of a spiral of death.
export class Stepper {
  private acc = 0;
  droppedTime = 0;
  constructor(readonly dt: number, readonly maxSteps: number) {}

  /** Returns how many fixed steps to run for this frame. */
  advance(realDt: number, timeScale: number): number {
    const frame = Math.min(Math.max(realDt, 0), 0.1) * timeScale;
    this.acc += frame;
    let steps = Math.floor(this.acc / this.dt + 1e-9);
    if (steps > this.maxSteps) {
      this.droppedTime += (steps - this.maxSteps) * this.dt;
      steps = this.maxSteps;
      this.acc = 0;
    } else {
      this.acc -= steps * this.dt;
    }
    return steps;
  }

  reset(): void {
    this.acc = 0;
  }
}
