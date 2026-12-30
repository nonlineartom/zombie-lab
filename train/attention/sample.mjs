// Generate teacher angles from local acoustic evidence with a hearing mask.
// Masked actors always move without direct sound, even while collecting labels.
import {openSync, writeSync, closeSync} from 'node:fs';
import {N, loadScorer, trial, seeds} from './study.mjs';
import {features, mask, socialProbe} from './peers.mjs';
import {observer} from './read.mjs';

const [file, count = 336, cue = 'pose', teacher, mix = 'mixed'] = process.argv.slice(2);
if (!['pose', 'plan'].includes(cue)) throw Error('Choose pose or plan');
if (!['mixed', 'extra'].includes(mix)) throw Error('Choose mixed or extra');
const extra = mix === 'extra';
if (extra && !teacher) throw Error('Extra pass needs an observer');
const predictor = teacher ? observer(teacher) : null;
if (!file || !Number.isSafeInteger(+count) || +count < 1) throw Error('Specify output file and positive start count');
const scorers = seeds.map(s => loadScorer('evidence/hunt/attention', s));
const fd = openSync(file, 'wx');
let total = 0;
for (let j = 0; j < Number(count); j++) {
  const seed = (extra ? 174350 : teacher ? 162204 : 147038) + j;
  const ordinary = ['moving','moving','fixed','moving','moving','shuffled','moving','silent','moving','fixed','moving'];
  const negative = ['silent','shuffled','silent','shuffled','moving','silent','moving','shuffled','fixed'];
  const names = extra ? negative : ordinary;
  const mode = names[j % names.length];
  const distance = [13.5, 11, 13, 8.5, 12.5, 14, 10][j % 7];
  const speed = extra ? [-1.35, 0, .4, 1.4, -.6][j % 5] : [0, -.8, 0, .9, 0][j % 5];
  const receives = mask(seed, N, [12, 18, 24, 12, 24, 30, 16, 12, 24, 12, 16, 12, 30][j % 13]);
  const frame = new Float32Array(60 * N * (features + 1));
  let cursor = 0;
  const sample = (x, label) => {
    frame.set(x, cursor);
    cursor += features;
    frame[cursor++] = label;
  };
  trial(seed, mode, scorers[j % 3], distance, speed, false, socialProbe(receives, predictor, sample, cue === 'plan'));
  writeSync(fd, Buffer.from(frame.buffer, 0, cursor * 4));
  total += cursor / (features + 1);
}
closeSync(fd);
console.log(total, 'training examples');
