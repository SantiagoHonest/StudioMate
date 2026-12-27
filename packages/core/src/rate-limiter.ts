import { StudioMateError } from '@studiomate/contracts';

/** Sliding one-minute window; stops a looping model from flooding the set with changes. */
export class RateLimiter {
  private timestamps: number[] = [];

  constructor(
    private readonly maxPerMinute: number,
    private readonly now: () => number = Date.now,
  ) {}

  consume(): void {
    const windowStart = this.now() - 60_000;
    this.timestamps = this.timestamps.filter((time) => time > windowStart);
    if (this.timestamps.length >= this.maxPerMinute) {
      throw new StudioMateError('RATE_LIMITED', 'Too many changes in the last minute');
    }
    this.timestamps.push(this.now());
  }
}
