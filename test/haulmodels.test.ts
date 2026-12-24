import { expect, it } from 'vitest';
import * as T from 'three';
import { SPECIES } from '../src/core/haul';
import { boat, LAMPS, rod } from '../src/client/haulboats';
import { lampOf } from '../src/client/haullamps';
import { duckBoat, skywhale, specimen } from '../src/client/haulmodels';
import { drifter, gift } from '../src/client/hauldrift';
import { DRIFTERS } from '../src/core/hauldrift';
import { cow } from '../src/client/haulnado';
import { chick } from '../src/client/haulchick';
import { cape, flight, octopus } from '../src/client/haulhero';
import { bent, part, robe } from '../src/client/haulemperor';
import { dentist, piece, sharpen, socket } from '../src/client/haulshark';
import { inflate, look } from '../src/client/haulball';
import { pack, packed, part as doll, stowaway } from '../src/client/haulgnome';
import { ANTICS } from '../src/core/haulgnome';
import { arc, blacken, charge, powder, stock, stocked } from '../src/client/haulbomb';
import { hew, hewn, quarried, quarry } from '../src/client/haulstone';
import { matte } from '../src/client/haulkit';
import { LOOKS } from '../src/core/haulball';
import { CATCH, HOME } from '../src/core/haulhero';
import { pocket, prop } from '../src/client/haulshove';
import { cosy, plump } from '../src/client/haulnap';
import { change, deckhand, penguin, SANTA, tailor } from '../src/client/haulpenguin';
import { eve, EVE, flurry, forest, grow, grown, parcel, ripe, type Helper } from '../src/client/haultree';
import { FLY, FULL as LADEN, HOPS, LIT, type Tree } from '../src/core/haultree';

// A model is code, and a slip in it shows as a black face, a corner gone missing or a fish the size of the harbour. No
// picture is drawn here: this catches those, and a model too heavy for a phone.
function check(name: string, model: T.Object3D, most: number, reach: number, least = .9) {
  let count = 0, dark = 0;
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    const { position, normal, color } = o.geometry.attributes as Record<string, T.BufferAttribute>;
    count += position!.count;
    expect(color!.count, name).toBe(position!.count);
    expect(position!.array.every(Number.isFinite), name).toBe(true);
    const at = (i: number) => o.geometry.index!.getX(i);
    const n = new T.Vector3(), [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    for (let i = 0; i < o.geometry.index!.count; i += 3) {
      a.fromBufferAttribute(position!, at(i)); b.fromBufferAttribute(position!, at(i + 1)); c.fromBufferAttribute(position!, at(i + 2));
      // A face of no size is not seen, so its light does not matter.
      if (b.sub(a).cross(c.sub(a)).length() < 1e-7) continue;
      for (let j = i; j < i + 3; j++) if (!(Math.abs(n.fromBufferAttribute(normal!, at(j)).length() - 1) < .01)) dark++;
    }
  });
  expect(dark, `${name}: corners without light`).toBe(0);
  expect(count, `${name}: vertices`).toBeLessThanOrEqual(most);
  const size = new T.Box3().setFromObject(model).getSize(new T.Vector3());
  expect(Math.max(size.x, size.y, size.z), `${name}: size`).toBeLessThan(reach);
  expect(Math.max(size.x, size.y, size.z), `${name}: size`).toBeGreaterThan(least);
}

it('every catch in HAUL can be drawn, golden or not: lit all over, light enough for a phone and as big as the rest', () => {
  SPECIES.forEach(([name], id) => check(name, specimen(id, id % 2 > 0), 4200, 3.4));
}, 60000);

it('every boat, skipper and deckhand can be drawn, and so can the duck and the sky whale', () => {
  for (let hull = 0; hull < 5; hull++) check(`boat ${hull}`, boat(0x35b8ff, hull), 4200, 5);
  for (let look = 0; look <= SANTA; look++) check(`outfit ${look}`, penguin(look, 0x35b8ff).group, 4500, 2);
  check('deckhand', deckhand(0xed493b), 2500, 1.4);
  check('duck', duckBoat(0x35b8ff).group, 4500, 4);
  check('sky whale', skywhale().mesh, 5000, 12);
}, 60000);

it('after dark every boat has light behind its windows and in its lamp, and none of it is there by day', () => {
  const panes = LAMPS.map((at, hull) => {
    const mesh = boat(0x35b8ff, hull), lamp = lampOf(mesh, hull), lit = mesh.children[0] as T.Mesh;
    lamp.show(0);
    expect(mesh.children.map(o => o.visible)).toEqual([false, false]);
    lamp.show(.5);
    expect(mesh.children.map(o => o.visible)).toEqual([true, true]);
    const pos = lit.geometry.getAttribute('position'), spot = new T.Vector3(), near = new T.Vector3(...at);
    expect(pos.array.every(Number.isFinite)).toBe(true);
    // The lamp's own glass is among it, all the way round.
    let own = 0;
    for (let i = 0; i < pos.count; i++) if (spot.fromBufferAttribute(pos, i).distanceTo(near) < .16) own++;
    expect(own, `lamp of boat ${hull}`).toBeGreaterThan(30);
    return pos.count - own;
  });
  // The smallest has no window. All others do.
  expect(panes[0]).toBe(0);
  for (const n of panes.slice(1)) expect(n).toBeGreaterThan(60);
});

it('a rod bends down to whatever pulls on it and springs back, with the end of the line on its tip all the while', () => {
  const { mesh, tip, bend } = rod(), at = mesh.geometry.getAttribute('position');
  check('rod', mesh, 700, 2.4);
  const spots = () => Array.from({ length: at.count }, (_, i) => new T.Vector3().fromBufferAttribute(at, i));
  const straight = spots(), start = tip.clone();
  let low = Infinity;
  for (const drag of [-.4, 0, .4, .8, 1.5]) {
    bend(drag);
    const now = spots();
    expect(Math.min(...now.map(p => p.distanceTo(tip)))).toBeLessThan(.03);
    // The reel and what holds the rod stay where they are.
    now.forEach((p, i) => { if (straight[i]!.y < 1) expect(p.distanceTo(straight[i]!)).toBeLessThan(.02); });
    expect(tip.y).toBeLessThan(low);
    low = tip.y;
  }
  expect(low).toBeGreaterThan(1);
  bend(0);
  expect(tip.distanceTo(start)).toBeCloseTo(0);
  spots().forEach((p, i) => expect(p.distanceTo(straight[i]!)).toBeCloseTo(0));
});

it('everybody who drifts by can be drawn, and whatever they toss', () => {
  DRIFTERS.forEach(({ name, gift: tossed }, kind) => {
    check(name, drifter(kind), 5000, 3.4);
    check(tossed, gift(kind), 1500, .8, .3);
  });
  check('cow', cow(), 4000, 3);
}, 60000);

it('the chick can be drawn at every age: an egg with a crack for each catch, then a bird with half of it on its head, then without', () => {
  const { group, show } = chick(0x35b8ff), calm = { ate: Infinity, sun: 1, still: false, turn: 0 };
  const draws = () => { let n = 0; group.traverseVisible(o => { n += Number(o instanceof T.Mesh); }); return n; };
  const seen = [0, 1, 2, 3, 24, 25, 9999].map(fed => {
    show({ fed }, 5, calm);
    check(`fed ${fed}`, group, 6500, 4);
    // Whatever it wore before is gone, and what is not to be seen is not drawn.
    expect(draws(), `fed ${fed}: draws`).toBeLessThanOrEqual(5);
    return draws();
  });
  expect(seen).toEqual([2, 2, 2, 5, 5, 4, 4]);
});

it('an egg that has just been fed for the third time shakes for a moment before the chick is out, and with reduced motion it is out at once', () => {
  const egg = (ate: number, still = false) => {
    const c = chick(0x35b8ff);
    c.show({ fed: 3 }, 5, { ate, sun: 1, still, turn: 0 });
    return c.egg;
  };
  expect([.2, 1, 1.2, 3, Infinity].map(ate => egg(ate))).toEqual([true, true, false, false, false]);
  expect(egg(.2, true)).toBe(false);
});

it('the octopus and the cape can be drawn, and the hero has the chick from where it was held to where it belongs', () => {
  const { group, show, held } = octopus();
  show(1, 0, Infinity, false, 5, 1, false);
  check('octopus', group, 9000, 4.5);
  check('cape', cape(), 2000, 1.6);
  group.updateMatrixWorld();
  const up = held(new T.Vector3()), home = new T.Vector3(-2, 0, 1), from = new T.Vector3(3, .5, -5), way = flight(from, up, home, 1);
  expect(way(0).at.distanceTo(from)).toBeCloseTo(0);
  expect(way(CATCH).at.distanceTo(up)).toBeCloseTo(.75);
  expect(way(HOME).at.distanceTo(home)).toBeCloseTo(.95);
  expect(way(1).at.distanceTo(from)).toBeCloseTo(0);
});

it('the Emperor can be drawn with all he comes with, and whoever bows gets up again', () => {
  check('barge', part('barge'), 8000, 6.5);
  check('swans', part('swans'), 6000, 4.5);
  check('Emperor', part('emperor'), 10000, 3);
  check('sceptre', part('arm'), 1000, 2.2);
  expect(robe()).toBe(false);
  expect([-1, 0, .85, 1.7, 9].map(s => bent(s, 1.7))).toEqual([0, 0, 1, 0, 0]);
  expect([-1, .01, .85, 1.69, 9].map(s => bent(s, 1.7, true))).toEqual([0, 1, 1, 1, 0]);
}, 60000);

it('the shark can be drawn with every tooth, and a tooth that was pulled is gone from its mouth', () => {
  check('upper jaw', piece('upper'), 6000, 4);
  check('lower jaw', piece('lower'), 6000, 5);
  check('eyes', piece('eyes'), 3000, 1.6);
  check('shut eyes', piece('shut'), 3000, 1.8);
  // Both are smaller than anything `check` is for.
  for (const name of ['tooth', 'plaster'] as const) expect(Array.from(piece(name).geometry.getAttribute('position').array).every(Number.isFinite), name).toBe(true);
  expect(sharpen()).toBe(false);
  const scene = new T.Scene(), it = dentist(scene), at = new T.Vector3(0, 1, 0);
  const state = { since: 5, out: [], gone: -1, snap: false, t: 0, still: true };
  const spots = it.draw(state, at, 1);
  expect(spots).toHaveLength(8);
  // The upper four hang over the lower four, each clear of the next.
  for (let i = 0; i < 4; i++) {
    expect(spots[i]!.at.y).toBeGreaterThan(spots[i + 4]!.at.y + .5);
    if (i) expect(spots[i]!.at.distanceTo(spots[i - 1]!.at)).toBeGreaterThan(.45);
    expect(socket(i)).toEqual(socket(i + 4));
  }
  const visible = () => { let n = 0; scene.traverse(o => { if (o instanceof T.Mesh && o.visible) n++; }); return n; };
  const all = visible();
  it.draw({ ...state, out: [{ tooth: 2, ago: 5, to: null }] }, at, 1);
  expect(visible()).toBe(all - 1);
  // It shuts its mouth on whoever pulled the wrong one.
  const shut = it.draw({ ...state, gone: .3, snap: true }, at, 1);
  expect(shut[0]!.at.y).toBeLessThan(spots[0]!.at.y - .3);
  it.leave();
  expect(scene.children).toHaveLength(0);
}, 60000);

it('the gnome can be drawn at everything he gets up to, and never has more about him than that takes', () => {
  check('gnome', doll('gnome'), 3600, 1.4);
  const him = stowaway();
  for (const antic of ANTICS.keys()) {
    check(`gnome's arms ${antic}`, doll(`arms${antic}`), 3000, 2.1, .4);
    check(`gnome's things ${antic}`, doll(`set${antic}`), 2600, 1.6);
    // One part to a picture, until all is there.
    expect(pack(antic)).toBe(false);
    expect(packed(antic)).toBe(true);
    him.show(antic, false);
    let meshes = 0;
    him.group.traverse(o => { if (o instanceof T.Mesh && o.visible) meshes++; });
    expect(meshes).toBe(3);
    // All of it is over the water, or as deep in it as a raft is.
    const box = new T.Box3().setFromObject(him.group);
    expect(box.min.y, ANTICS[antic]).toBeGreaterThan(-.2);
    expect(box.max.y, ANTICS[antic]).toBeLessThan(2);
    expect(box.max.y, ANTICS[antic]).toBeGreaterThan(.6);
  }
}, 60000);

it('the bomb can be drawn, and so can its bang, which leaves nothing behind', () => {
  expect(stocked()).toBe(false);
  check('bomb', charge('bomb'), 2000, 1.4);
  check('star', charge('star'), 600, 3);
  check('puff', charge('puff'), 400, 2.1);
  // The smaller ones.
  for (const name of ['spark', 'sprat', 'perch', 'dab', 'soot'] as const) check(name, charge(name), 700, 1.2, .3);
  expect(stock()).toBe(false);
  expect(stocked()).toBe(true);
  const scene = new T.Scene(), it = powder(scene), at = new T.Vector3(0, 2, 0), facing = new T.Quaternion();
  const meshes = () => { let n = 0; scene.traverse(o => { if (o instanceof T.Mesh) n++; }); return n; };
  const held = { beat: .1, red: 1, out: false, spin: 0, t: 1, still: false };
  it.hold(at, 1, held);
  expect([it.here, meshes()]).toEqual(['bomb', 2]);
  for (let s = 0; s < 3.2; s += .1) for (const still of [false, true]) for (const wet of [false, true]) it.blow(at, 1, s, { wet, still, lasts: 3.2, facing });
  expect(it.here).toBe('bang');
  scene.traverse(o => { if (o instanceof T.Mesh && o.visible) expect([o.position.x, o.position.y, o.position.z, o.scale.x].every(Number.isFinite)).toBe(true); });
  // The next one, right after it.
  it.hold(at, 1, held);
  expect([it.here, meshes()]).toEqual(['bomb', 2]);
  it.leave();
  expect([it.here, meshes()]).toEqual([null, 0]);
  const [from, to] = [new T.Vector3(0, 1, 0), new T.Vector3(4, 3, 0)];
  expect([0, .5, 1].map(f => arc(from, to, f, 2).y)).toEqual([1, 4, 3]);
}, 60000);

it('whoever the bomb went off on is black all over but for the eyes, and clean again after', () => {
  const { group } = penguin(2, 0x35b8ff), eyes = charge('soot');
  group.add(eyes);
  const light = () => group.children.map(o => ((o as T.Mesh).material as T.MeshLambertMaterial).color.r);
  blacken(group, 1, eyes);
  expect(Math.max(...light().slice(0, -1))).toBeLessThan(.05);
  expect(light().at(-1)).toBe(1);
  blacken(group, 0, eyes);
  expect(light()).toEqual(light().map(() => 1));
});

it('a skipper puts on another suit and has their own back after, and keeps what else they carry', () => {
  const skipper = penguin(2, 0x35b8ff), suit = tailor(SANTA, 0x35b8ff), mug = new T.Object3D(), worn = () => skipper.parts.map(part => part.geometry);
  skipper.group.add(mug);
  const own = { cut: worn(), top: skipper.top }, santa = { cut: suit.parts.map(part => part.geometry), top: suit.top };
  change(skipper, suit);
  expect([skipper.look, skipper.top, suit.look, suit.top]).toEqual([SANTA, santa.top, 2, own.top]);
  worn().forEach((cut, i) => expect(cut).toBe(santa.cut[i]));
  expect(skipper.group.children).toEqual([...skipper.parts, mug]);
  change(skipper, suit);
  expect([skipper.look, skipper.top, suit.look]).toEqual([2, own.top, SANTA]);
  worn().forEach((cut, i) => expect(cut).toBe(own.cut[i]));
});

it('the flamingo and all that goes with it can be drawn, and are made once', () => {
  for (const [name, most, wide] of [['flamingo', 6000, 2.6], ['drink', 3600, 1.2], ['zed', 100, .5], ['sprat', 1600, .8]] as const) check(name, cosy(name), most, wide, wide / 3);
  expect(cosy('flamingo').geometry).toBe(cosy('flamingo').geometry);
  expect(plump()).toBe(false);
});

it('the snorkel, the starfish and the water that flies can be drawn, and are made once', () => {
  for (const [name, most, wide] of [['snorkel', 2600, 1.6], ['starfish', 1400, 1.2], ['splash', 3200, 2.6], ['ring', 400, 1.1]] as const) check(name, prop(name), most, wide, .5);
  expect(pocket()).toBe(false);
  expect(prop('ring').geometry).toBe(prop('ring').geometry);
});

it('the stone and the golden rod can be drawn, from the way up to the way down, and leave nothing behind', () => {
  for (const [name, most, wide] of [['rock', 3000, 3.6], ['rod', 2200, 2.5], ['glint', 500, 2.1]] as const) check(name, hewn(name), most, wide);
  expect(hew()).toBe(false);
  expect(quarried()).toBe(true);
  const scene = new T.Scene(), light = () => new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial({ uniforms: { t: { value: 0 }, fade: { value: 0 } } }));
  const it = quarry(scene, light), at = new T.Vector3(1, 0, -2);
  expect(it.here).toBe(false);
  for (const still of [false, true]) for (let since = 0; since < 28; since += .25) {
    const free = since - 14, gone = free - 3.6, up = it.rise(at, 1.2, { since, gone, t: since, still });
    const handle = it.show(1.2, { pull: since % 1, free, lasts: 3.6, hand: since > 16 ? new T.Vector3(1, 3, -2) : null, up, t: since, still, night: .5 });
    expect([handle.x, handle.y, handle.z, up].every(Number.isFinite)).toBe(true);
    scene.traverse(o => { if (o instanceof T.Mesh && o.visible) expect([o.position.x, o.position.y, o.position.z, o.scale.x].every(Number.isFinite)).toBe(true); });
    expect(it.out).toBe(free >= 0);
    // The handle can be reached as long as the stone is up.
    if (since > 2 && gone < 0) { expect(up).toBeCloseTo(1); expect(handle.y).toBeGreaterThan(1.5); }
  }
  expect(it.rise(at, 1.2, { since: 27.9, gone: 2, t: 1, still: false })).toBe(0);
  it.leave();
  expect([it.here, scene.children.length]).toEqual([false, 0]);
}, 60000);

it('the beach ball can be drawn, and all it turns into, each as big as the ball', () => {
  LOOKS.forEach(([name], i) => {
    const mesh = new T.Mesh(look(i), matte(true));
    check(name, mesh, 6000, 3.1);
    expect(look(i), name).toBe(mesh.geometry);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox!.max.x, name).toBeGreaterThan(.95);
  });
  expect(inflate()).toBe(false);
}, 60000);

it('a catch that comes up again is not built again, and each has a body of its own to paint and bend', () => {
  const first = specimen(1), again = specimen(1);
  expect(again.geometry).toBe(first.geometry);
  expect(again.material).not.toBe(first.material);
  expect(specimen(1, true).geometry).not.toBe(first.geometry);
  for (let id = 10; id < 30; id++) specimen(id);
  expect(specimen(1).geometry).not.toBe(first.geometry);
}, 60000);

it('the Christmas tree can be drawn, from the first fish on it until they all jump off, with a present for everybody, and leaves nothing behind', () => {
  for (const [name, most, wide, least] of [['floe', 1600, 4.3, 3], ['tree', 9000, 5, 4], ['star', 200, 1, .8], ['bauble', 900, .8, .5], ['confetti', 1600, 2.2, 1.5]] as const) check(name, grown(name), most, wide, least);
  check('present', parcel(0x35b8ff), 700, .9, .6);
  expect(grow()).toBe(false);
  expect(ripe()).toBe(true);
  for (const software of [true, false]) flurry(new T.Scene(), software).fall(1, 5, 300, 0);
  expect([eve(null), eve(0), eve(EVE + 3)]).toEqual([0, 0, 0]);
  expect(eve(EVE / 2)).toBeCloseTo(.85, 5);
  const scene = new T.Scene(), wood = forest(scene), at = new T.Vector3(-3, 0, -11), boat = new T.Vector3(-1, 1, 0);
  const tree: Tree = { from: 0, hung: Array.from({ length: LADEN }, (_, i) => [i % 2 ? 'ada' : 'ben', 1000 * i, i % 5 ? i : -1]) }, lit = 1000 * (LADEN - 1 + FLY);
  const draw = (ms: number, opened?: number, still = false) => wood.draw(tree, ms, { at, size: 1, px: 40, still, night: .5, from: who => who === 'ada' ? boat : null,
    helpers: [{ who: 'ada', paint: 0x35b8ff, opened, at: boat }, { who: 'ben', paint: 0xff4f64, opened: undefined, at: null }] satisfies Helper[] });
  for (const still of [false, true]) {
    for (let ms = 0; ms <= lit + 1000 * LIT; ms += 170) {
      const present = draw(ms, undefined, still);
      scene.updateMatrixWorld(true);
      scene.traverse(o => { expect(o.matrixWorld.elements.every(Number.isFinite), `${ms}`).toBe(true); });
      // Nothing to open before it is lit, and no longer once it is about to be over.
      if (ms < lit + 1200 || ms > lit + 1000 * LIT - 1000) expect(present, `${ms}`).toBeNull();
      if (ms > lit + 3500 && ms < lit + 1000 * LIT - 2000) expect(present, `${ms}`).not.toBeNull();
    }
    expect(draw(1000 * FLY + 500, undefined, still)).toBeNull();
    expect(wood.shown).toEqual({ hung: 1, lit: false, gifts: 0, away: 0 });
    draw(lit + 9000, undefined, still);
    expect(wood.shown).toEqual({ hung: LADEN, lit: true, gifts: 2, away: 0 });
  }
  // One that was opened comes over, bursts, and is gone.
  const opened = lit + 10000;
  expect(draw(opened - 500 * HOPS, opened)).toBeNull();
  expect(wood.shown).toMatchObject({ gifts: 1, away: 1 });
  draw(opened + 500, opened);
  expect(wood.shown).toMatchObject({ gifts: 1, away: 0 });
  draw(opened + 2000, opened);
  expect(wood.shown!.gifts).toBe(1);
  wood.leave();
  expect(wood.shown).toBeNull();
  expect(scene.children).toHaveLength(0);
});
