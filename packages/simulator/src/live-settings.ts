import {
  StudioMateError,
  type ChangeRequest,
  type ChangeResult,
  type LaunchQuantization,
  type Locator,
  type MonitoringState,
  type RecordQuantization,
  type SessionSettings,
} from '@studiomate/contracts';

type LiveChange = Extract<
  ChangeRequest,
  {
    kind:
      | 'set_time_signature'
      | 'set_quantization'
      | 'set_metronome'
      | 'add_locator'
      | 'set_track_monitoring';
  }
>;

/** Session settings of the simulator (Remote Script 0.4 features). Invented, like the rest. */
export class SimLiveSettings {
  timeSignature = { numerator: 4, denominator: 4 };
  private launchQuantization: LaunchQuantization = '1 bar';
  private recordQuantization: RecordQuantization = 'none';
  private metronome = false;
  private readonly locators: Omit<Locator, 'index'>[] = [];
  private readonly monitoring = new Map<string, MonitoringState>();

  settings(isPlaying: boolean): SessionSettings {
    return {
      timeSignature: { ...this.timeSignature },
      launchQuantization: this.launchQuantization,
      recordQuantization: this.recordQuantization,
      metronome: this.metronome,
      sessionRecord: false,
      arrangementRecord: false,
      // The simulator never hears anything played, so there is never anything to capture.
      canCaptureMidi: false,
      isPlaying,
      locators: this.locators.map((locator, index) => ({ index, ...locator })),
    };
  }

  monitoringOf(trackId: string): MonitoringState {
    return this.monitoring.get(trackId) ?? 'auto';
  }

  apply(change: LiveChange): ChangeResult {
    switch (change.kind) {
      case 'set_time_signature':
        this.timeSignature = { numerator: change.numerator, denominator: change.denominator };
        return { ...this.timeSignature };
      case 'set_quantization':
        if (change.target === 'launch') this.launchQuantization = change.value;
        else this.recordQuantization = change.value;
        return { target: change.target, value: change.value };
      case 'set_metronome':
        this.metronome = change.enabled;
        return { enabled: change.enabled };
      case 'add_locator':
        if (this.locators.some((locator) => locator.timeBeats === change.timeBeats)) {
          throw new StudioMateError('CONFLICT', 'There is already a locator there');
        }
        this.locators.push({ name: change.name ?? '', timeBeats: change.timeBeats });
        this.locators.sort((a, b) => (a.timeBeats ?? 0) - (b.timeBeats ?? 0));
        return { timeBeats: change.timeBeats, name: change.name ?? '' };
      case 'set_track_monitoring':
        this.monitoring.set(change.trackId, change.monitoring);
        return { monitoring: change.monitoring };
    }
  }
}
