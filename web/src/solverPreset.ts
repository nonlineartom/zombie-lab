import type { MjOption } from '@mujoco/mujoco';
import type { Pack } from './pack.ts';

/**
 * Suppress unused touch-site readouts between policy decisions. The 200 Hz
 * contact solver and mj_contactForce are unaffected. Use only for packs
 * that read sensordata just once per control interval, after its final step.
 * Call restore() before that step and in a finally block on early exit.
 */
export class TouchSchedule {
  readonly enabled: boolean;
  readonly flag: number;
  private readonly opt: MjOption;
  private pending = false;

  constructor({ model, mj }: Pick<Pack, 'model' | 'mj'>) {
    this.opt = model.opt;
    this.flag = mj.mjtDisableBit.mjDSBL_SENSOR.value;
    const touch = mj.mjtSensor.mjSENS_TOUCH.value;
    // Sensor history, plugins, noise and periodic sampling can depend on
    // intermediate steps. Fall back to native scheduling for such models.
    this.enabled = model.nsensor > 0 && model.nsensor === model.nsensordata && model.nhistory === 0
      && model.sensor_type.every((x: number) => x === touch)
      && model.sensor_dim.every((x: number) => x === 1)
      && model.sensor_plugin.every((x: number) => x === -1)
      && model.sensor_noise.every((x: number) => x === 0)
      && model.sensor_history.every((x: number) => x === 0)
      && model.sensor_delay.every((x: number) => x === 0)
      && model.sensor_interval.every((x: number) => x === 0);
  }

  begin() {
    if (!this.enabled || this.pending || (this.opt.disableflags & this.flag)) return;
    this.opt.disableflags |= this.flag;
    this.pending = true;
  }

  restore() {
    if (!this.pending) return;
    this.opt.disableflags &= ~this.flag;
    this.pending = false;
  }
}
