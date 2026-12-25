// More than 5% slow frames in two consecutive windows lowers one visual
// setting. Recovery requires five clean windows to avoid oscillation.
export class AdaptiveQuality {
  stage = 0;
  private frames = 0;
  private slow = 0;
  private streak = 0;
  observe(ms: number) {
    if (ms <= 0 || ms > 250) return false;
    if (ms > 20) this.slow++;
    if (++this.frames < 120) return false;
    if (this.slow > 6) this.streak = Math.max(0, this.streak) + 1;
    else if (this.slow <= 1) this.streak = Math.min(0, this.streak) - 1;
    else this.streak = 0;
    this.frames = this.slow = 0;
    const previous = this.stage;
    if (this.streak >= 2) this.stage = Math.min(7, this.stage + 1);
    if (this.streak <= -5) this.stage = Math.max(0, this.stage - 1);
    if (this.stage !== previous) this.streak = 0;
    return this.stage !== previous;
  }
}
