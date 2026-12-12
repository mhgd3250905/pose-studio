// node --test tests/next03-neck-rom.mjs
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';
import {axisRange, clampActive, clampPose, eulerToQ, makeTable, measureJoint, poseOver, swingTwist, TOL} from '../site/rom.js';

const guard = makeTable({prof:'guard', nextBody:'next3'});
const turn = angle => eulerToQ([0, angle, 0]);
const twist = q => swingTwist(q, [0, 1, 0]).tau;
const near = (value, expected, tol = 1e-6) => assert.ok(Math.abs(value-expected) <= tol, value+' vs '+expected);
const pair = (neck, head) => ({neck:turn(neck), head:turn(head)});

test('Next 03 keeps single-joint travel, opposite turns, and the two 45° profiles', () => {
  for (const s of [-1,1]) {
    for (const P of [pair(85*s,0), pair(0,75*s), pair(85*s,-75*s), pair(55*s,50*s)])
      assert.deepEqual(poseOver(P, guard), []);
    for (const prof of ['normal','trainer']) {
      const table = makeTable({prof, nextBody:'next3'}), P = pair(45*s,45*s);
      assert.deepEqual(poseOver(P, table), []);
      for (const id of ['neck','head'])
        near(twist(clampActive(id, {...P, [id]:turn(60*s)}, table).q), 45*s);
    }
    for (const nextBody of [null,'next','next2','next4'])
      assert.deepEqual(poseOver(pair(85*s,75*s), makeTable({prof:'guard', nextBody})), []);
  }
});

test('Only the edited joint yields, and its slider has the same asymmetric range', () => {
  for (const [id, peer, limit, peerLimit] of [['head','neck',75,85], ['neck','head',85,75]]) {
    for (const s of [-1,1]) {
      const P = {[peer]:turn(s*peerLimit), [id]:turn(0)};
      const range = axisRange(id, [0,0,0], 1, P, guard);
      near(range[s>0 ? 1 : 0], s*(105-peerLimit), TOL);
      near(range[s>0 ? 0 : 1], -s*limit, TOL);
      let prev = P[id];
      for (let a=0; a<=limit; a++) {
        const input = {...P, [id]:turn(s*a)}, before = structuredClone(input);
        const result = clampActive(id, input, guard, prev);
        assert.deepEqual(input, before);
        assert.equal(result.fixDeps, undefined);
        near(twist(result.q), s*Math.min(a,105-peerLimit));
        if (result.changed) {
          const {k,lim,over} = result.items[0];
          assert.equal(k,'headNeckRot');
          assert.equal(lim,105);
          near(over,a+peerLimit-105);
        }
        prev = result.q;
      }
    }
  }
});

test('Compound yaw is measured in swing–twist space, preserving swing and quaternion sign equivalence', () => {
  const P = {neck:turn(65), head:eulerToQ([-31,40,20])};
  const value = q => measureJoint('head', {...P, head:q}, guard).v;
  near(value(P.head).rot, 44.159893);
  for (const head of [P.head, Object.fromEntries(Object.entries(P.head).map(([k,v]) => [k,-v]))]) {
    const result = clampActive('head', {...P, head}, guard);
    const actual = value(result.q);
    near(actual.rot, 40);
    near(actual.flex, value(head).flex);
    near(actual.lat, value(head).lat);
    assert.equal(clampActive('head', {...P, head:result.q}, guard).changed, false);
  }
  assert.equal(clampActive('head', {...P, head:eulerToQ([-31,40,-20])}, guard).changed, false);
  const [,max] = axisRange('head', [-31,0,20], 1, P, guard);
  assert.ok(max < 40);
  near(twist(eulerToQ([-31,max,20])), 40, TOL);
});

test('Imported poses are reported without mutation. Explicit correction remains stable', () => {
  for (const P of [pair(85,75), pair(-85,-75), pair(-160,-160)]) {
    const original = structuredClone(P);
    assert.ok(poseOver(P,guard).length > 0);
    const fix = clampPose(P,guard);
    assert.deepEqual(P, original);
    assert.deepEqual(fix.after, []);
    assert.deepEqual(clampPose(fix.P,guard).changed, []);
  }
  near(twist(clampPose(pair(10,170),guard).P.neck),10);
});

test('Existing animation data requires no additional neck corrections', () => {
  const dir = new URL('../site/anim/', import.meta.url);
  let count = 0;
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const {frames} = JSON.parse(readFileSync(new URL(file,dir),'utf8'));
    for (const [frame,{q}] of (frames ?? []).entries()) {
      const joint = id => {const [x,y,z,w] = q[id] ?? [0,0,0,1]; return {x,y,z,w};};
      const P = {head:joint('head'), neck:joint('neck')};
      assert.ok(Math.abs(twist(P.head) + twist(P.neck)) <= 105+TOL, file+' #'+frame);
      count++;
    }
  }
  assert.ok(count > 0);
});
