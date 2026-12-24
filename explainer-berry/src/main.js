// "A banana is a berry, but a strawberry isn't" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, C, prog, env } from './core.js';
import { makeFrame, pop, sc } from './frame.js';
import { makeCheck, hdrFor } from './props.js';
import { makeFruit } from './fruit.js';
import { makeGarden } from './garden.js';
// juice: glossy blobs with a bright wet rim
const WIPE = `float jh(vec2 q){ vec3 p = vec3(q * 4.2, t * 1.3); vec3 w = vec3(vnoise(p * .9 + 3.1), vnoise(p * .9 + 9.7), 0.) * 1.5; return vnoise(p + w) * .72 + vnoise(p * 2.1 + w * 1.6 + 5.) * .28; }
void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float n = jh(q), e = .004, d = a * 1.8 - 1.15 * n - .5 * length(q);
  vec2 g = vec2(jh(q + vec2(e, 0.)) - n, jh(q + vec2(0., e)) - n) / e; vec3 N = normalize(vec3(-g * .32, 1.)), L = normalize(vec3(-.45, .65, .7));
  vec3 c = mix(vec3(.20, .006, .04), vec3(.70, .05, .06), smoothstep(.25, .75, n)) * (.55 + .6 * max(dot(N, L), 0.)); float sp = max(dot(reflect(-L, N), vec3(0., 0., 1.)), 0.); c += vec3(1., .8, .7) * (pow(sp, 60.) * .9 + pow(sp, 9.) * .10);
  c += vec3(.55, .10, .05) * (1. - smoothstep(0., .10, d)); gl_FragColor = vec4(c, smoothstep(0., .02, d)); }`;
function makeCross() {
  const g = makeCheck(), red = new THREE.Color(C.day); g.children[0].material = new THREE.MeshPhysicalMaterial({ color: red.clone().multiplyScalar(0.45), emissive: hdrFor(C.day), emissiveIntensity: 0.5, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.1 });
  const tick = g.children[1]; g.remove(tick); [1, -1].forEach(s => { const b = new THREE.Mesh(new THREE.BoxGeometry(48, 11, 8), tick.material); b.position.z = 11; b.rotation.z = s * Math.PI / 4; g.add(b); }); return g;
}
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, put, label } = f, fruit = makeFruit({ envMap }), garden = makeGarden({ envMap });
  const yes = put(makeCheck(), 300, 1300), no = put(makeCross(), 780, 1300), many = label('ABOUT 200 ON ONE BERRY', 40, C.cream, 540, 1330);
  draw = t => {
    const inFruit = t < 3.3 || (t >= 7.7 && t < 18.9), w = inFruit ? fruit : garden; w.update(t);
    sc(yes, 1.6 * pop(t, 1.12, 3.2)); yes.rotation.y = 0.5 * Math.sin(t * 2.2); sc(no, 1.6 * pop(t, 2.5, 3.2)); no.rotation.y = 0.5 * Math.sin(t * 2.2 + 1);
    sc(many, pop(t, 22.6, 24.15));
    f.draw([w.scene, w.camera], t, { sh: [0.26 + 0.42 * Math.max(env(t, 21.7, 22, 23.9, 24.2), env(t, 24.5, 24.8, 26, 26.5)), 0, 0.42 * env(t, 22.5, 22.8, 23.9, 24.15)] });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
