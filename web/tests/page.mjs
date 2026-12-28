// The parts of the page that choose and speak: the list of zombies gives each its own controller and a name for a person, and the
// hints say the right thing at the right moment.   node tests/page.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Coach } from '../src/coach.ts';
import { TEST_BODY, controllerFor, nameOf, remarkOf, roster } from '../src/roster.ts';
const root = new URL('../../', import.meta.url); let failed = 0; const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };

const P = (id, bodies, more = {}) => ({ id, body: bodies[0], bodies, label: null, steps: 1e6, ...more });
const lab = { policy: null, current: 'family', policies: [P('family', ['office_worker', 'nurse']), P('one_arm_preview', ['one_arm'], { exported: '2026-12-28T03:00' }), P('one_arm', ['one_arm'], { exported: '2026-12-28T02:00' }), P('nurse_new', ['nurse'], { exported: '2027' }), P('old', ['v1'], { steps: 5e6 }), P('older', ['v1']), P('x', ['some_new_one'], { label: 'New (walks; falls)' })] };
check(controllerFor('nurse', lab).id === 'family', 'the default controller drives the zombies it knows'); check(controllerFor('one_arm', lab).id === 'one_arm', 'a finished controller goes before a newer preview');
check(controllerFor(TEST_BODY, lab).id === 'old' && controllerFor('nobody', lab) === null, 'the most trained of the old ones, and none for a stranger');
const list = roster(lab); check(list[0].id === 'office_worker' && list.at(-1).id === TEST_BODY && list.find((z) => z.id === 'some_new_one').name === 'Some new one', `the list: ${list.map((z) => z.name).join(', ')}`);
check(remarkOf(lab.policies.at(-1)) === 'walks; falls' && remarkOf(lab.policies[0]) === '', 'remarks in brackets are read from the label');
const bodies = readdirSync(new URL('model/bodies/', root)).filter((f) => f.endsWith('.xml')).map((f) => f.slice(0, -4)), shipped = readdirSync(new URL('bundles/', root)).filter((id) => id !== 'current' && existsSync(new URL(`bundles/${id}/policy.json`, root)) && !existsSync(new URL(`bundles/${id}/HIDDEN`, root))).map((id) => { const b = JSON.parse(readFileSync(new URL(`bundles/${id}/policy.json`, root), 'utf8')); return { id, body: b.body ?? null, bodies: b.bodies, label: b.label ?? null, steps: 0 }; });
const lost = bodies.filter((b) => !controllerFor(b, { policy: null, policies: shipped })); check(!lost.length, `every body has a controller to load${lost.length ? `, but not ${lost.join(', ')}` : ''}`);
check(bodies.every((b) => nameOf(b) !== b && !/_/.test(nameOf(b))), 'and a name without underscores');

const at = { touching: false, down: false, crawler: false, distance: 4, speed: 0, falls: 0, mass: 74 };
const say = (coach, seconds, scene) => { let text = ''; for (let t = 0; t < seconds; t += 1 / 60) text = coach.step(1 / 60, scene); return text.replace(/<[^>]+>/g, ''); };
let c = new Coach();
check(say(c, 0.8, at) === '' && /coming for you.*Shift \+ W/.test(say(c, 1, at)), 'a second to look, then what to do');
check(/has you/.test(say(c, 1, { ...at, touching: true, distance: 0.6 })), 'when it holds the player');
say(c, 0.3, { ...at, speed: 4.4 }); check(say(c, 0.2, { ...at, touching: true, speed: 4.4, distance: 0.4 }) === '' && /Still standing/.test(say(c, 1.6, at)), 'a hit is left to be seen, then the advice');
check(/Down.*S.*room/.test(say(c, 1.5, { ...at, down: true, falls: 1, distance: 1 })) && /watch it get up/.test(say(c, 1, { ...at, down: true, falls: 1, distance: 2.5 })), 'down: step back; then watch');
check(/in its way/.test(say(c, 2.5, { ...at, down: true, falls: 1, touching: true, distance: 0.6 })), 'lying against the player: he is in its way');
check(/coming? again|comes again/.test(say(c, 8, { ...at, falls: 1 })), 'once more'); say(c, 3, { ...at, down: true, falls: 2, distance: 2.5 });
say(c, 1.4, { ...at, falls: 2 }); check(/next zombie/.test(say(c, 1, { ...at, falls: 2 })) && c.done && say(c, 8, { ...at, falls: 2 }) === '', 'after the second knock-down: what else there is, then silence');
check(/in its way/.test(say(c, 3, { ...at, down: true, falls: 3, touching: true })) && say(c, 4, { ...at, down: true, falls: 3 }) === '', 'later only when the player pins it');
c = new Coach(); say(c, 2, { ...at, mass: 146 }); say(c, 0.3, { ...at, mass: 146, touching: true, speed: 4 }); check(/146 kg/.test(say(c, 2, { ...at, mass: 146 })), 'the builder: its weight, and to try again');
c = new Coach(true); check(say(c, 5, at) === '' && say(c, 5, { ...at, touching: true }) === '', 'nothing for someone who has been here');
process.exit(failed ? 1 : 0);
