/** A musical input the library cannot read or a result outside MIDI. Never a crash. */
export class MusicError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MusicError';
  }
}

export const musicError = (message: string): MusicError => new MusicError(message);
