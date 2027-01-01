/** Materialerne: hud, øjne, hår og udstyr. Mønstrene er formler i hvilestillingen, så de følger kroppen. */
import * as THREE from "three";
import type { Stuff } from "./gear";
import type { Landmarks } from "./body";
import type { Recipe } from "./recipe";

const NOISE = `
float hh(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ return .55*n3(p)+.28*n3(p*2.1+5.)+.17*n3(p*4.3+9.); }
vec3 bumped(vec3 n, vec3 vp, float h, float k){ vec3 dx=dFdx(vp),dy=dFdy(vp); vec3 r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1);
 vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2)*k; return normalize(abs(d)*n-g); }`;

export interface SkinUniforms {
  uSkin: { value: THREE.Color }; uCloth: { value: THREE.Color }; uHair: { value: THREE.Color }; uLip: { value: number }; uFreckle: { value: number }; uAge: { value: number }; uStubble: { value: number };
  uMuscle: { value: number }; uMouth: { value: THREE.Vector3 }; uEye: { value: THREE.Vector3 }; uCheek: { value: THREE.Vector3 }; uChin: { value: THREE.Vector3 };
}
export function skinMaterial(src: THREE.MeshStandardMaterial, mark: Landmarks): { mat: THREE.MeshStandardMaterial; u: SkinUniforms } {
  const mat = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, roughness: 0.95, metalness: 0 });
  const u: SkinUniforms = {
    uSkin: { value: new THREE.Color() }, uCloth: { value: new THREE.Color() }, uHair: { value: new THREE.Color() }, uLip: { value: 0 }, uFreckle: { value: 0 }, uAge: { value: 0 }, uStubble: { value: 0 },
    uMuscle: { value: 0.5 }, uMouth: { value: mark.mouth }, uEye: { value: mark.eye }, uCheek: { value: mark.cheek }, uChin: { value: mark.chin },
  };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("void main() {", "attribute vec3 aRest; varying vec3 vRest;\nvoid main() {\nvRest = aRest;");
    s.fragmentShader = s.fragmentShader.replace("void main() {", `varying vec3 vRest; uniform vec3 uSkin,uCloth,uHair,uMouth,uEye,uCheek,uChin; uniform float uLip,uFreckle,uAge,uStubble,uMuscle;${NOISE}\nvoid main() {`)
      .replace("#include <map_fragment>", `
vec4 tx = texture2D(map, vMapUv);
float onHead = smoothstep(uChin.y-.03, uChin.y+.01, vRest.y) * step(abs(vRest.x), .13);
// Færre muskler giver også mindre malet skygge.
vec4 far = texture2D(map, vMapUv, 3.);
vec3 ratio = mix(mix(far.rgb, tx.rgb, clamp(.25+uMuscle*.75,0.,1.)), tx.rgb, max(onHead, 1.-far.a)) / .25;
ratio = mix(vec3(dot(ratio, vec3(.33))), ratio, .8);
vec3 skin = uSkin * ratio;
vec3 q = vec3(abs(vRest.x), vRest.yz);
float lip = (1.-smoothstep(.6,1.,length((q-uMouth)/vec3(.029,.0105,.03)))) * smoothstep(1.03,1.25, ratio.r/max(ratio.g,.01));
skin = mix(skin, skin*vec3(1.25,.55,.55), lip*(.25+uLip*.75));
float spots = smoothstep(.71,.8, n3(vRest*420.)) * smoothstep(.35,.6,n3(vRest*90.));
float spotAt = onHead * (1.-smoothstep(.02,.06, length((q-uCheek-vec3(-.015,0.,0.))/vec3(1.,1.,2.)))) + .25*(1.-onHead)*step(1.2,vRest.y);
skin = mix(skin, skin*vec3(.62,.42,.32), spots*spotAt*uFreckle);
float beard = onHead * smoothstep(uEye.y-.028, uMouth.y+.006, vRest.y) * smoothstep(-.045,.0,vRest.z) * (1.-lip) * (1.-smoothstep(.6,1.,length((q-uMouth)/vec3(.024,.009,.04))));
skin = mix(skin, uHair*.55+skin*.18, uStubble*beard*(.6+.4*n3(vRest*900.)));
// Alder: linjer i panden, ved øjnene og om munden.
float fore = smoothstep(uEye.y+.03,uEye.y+.04,vRest.y)*(1.-smoothstep(uEye.y+.065,uEye.y+.075,vRest.y))*step(0.,vRest.z)*smoothstep(.055,.03,q.x);
float w1 = fore*smoothstep(.75,1.,sin(vRest.y*620.+n3(vRest*60.)*4.));
vec2 cr = q.xy-(uEye.xy+vec2(.02,.0)); float w2 = smoothstep(.8,1.,sin(atan(cr.y,cr.x)*9.))*smoothstep(.026,.008,length(cr))*step(.0,cr.x)*step(0.,vRest.z);
vec2 nl = q.xy-uMouth.xy; float w3 = smoothstep(.0028,.0,abs(nl.x-.03+nl.y*.45))*smoothstep(-.012,.0,nl.y)*smoothstep(.032,.018,nl.y)*step(0.,vRest.z);
float wrinkle = uAge*onHead*clamp(w1*.8+w2*.7+w3,0.,1.);
skin *= mix(vec3(1.), vec3(.68,.6,.57), wrinkle);
diffuseColor.rgb = mix(uCloth*(tx.rgb/.2158)*(.85+.3*fb(vRest*vec3(500.,60.,500.))), skin, smoothstep(.3,.7,tx.a));`)
      .replace("vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;", "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\nmapN.xy *= mix(.3+.7*uMuscle, 1., onHead);")
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.diffuseColor += vec3(.012,.002,.0)*smoothstep(.5,.0,abs(dot(normal,normalize(vViewPosition))));");
  };
  return { mat, u };
}

export function eyeMaterial(src: THREE.MeshStandardMaterial): { mat: THREE.MeshStandardMaterial; u: { uIris: { value: THREE.Color } } } {
  const mat = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.22 });
  const u = { uIris: { value: new THREE.Color() } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform vec3 uIris;\nvoid main() {").replace("#include <map_fragment>", `
vec3 e = texture2D(map, vMapUv).rgb; float d = distance(vMapUv, vec2(.497,.5));
float iris = 1.-smoothstep(.098,.108,d); float lum = dot(e, vec3(.45,.4,.15)); float shine = smoothstep(.45,.7,e.b);
e = mix(e, mix(uIris*(.25+lum*9.)*smoothstep(.02,.05,d), vec3(1.), shine), iris);
diffuseColor.rgb = e;`);
  };
  return { mat, u };
}

export function hairMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughness: 0.55, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("void main() {", "attribute vec3 aRest; varying vec3 vRest;\nvoid main() {\nvRest = aRest;");
    // Teksturen er lysegrå; fine hårstrå lægges oveni.
    s.fragmentShader = s.fragmentShader.replace("void main() {", `varying vec3 vRest;${NOISE}\nvoid main() {`).replace("#include <map_fragment>", "float g = texture2D(map, vMapUv).g; diffuseColor.rgb *= (g/.42)*(.8+.45*n3(vRest*vec3(700.,45.,700.)));");
  };
  return mat;
}

const STUFF: Record<Stuff, { rough: number; metal: number; code: string }> = {
  // hgt = højde (til lys og skygge), tone = farvens styrke, rgh = ruhed, mtl = hvor meget metallet stadig er metal,
  // stain og st = pletternes farve og styrke (rust). Mudderet på støvler og kanter lægges fælles i gearMaterial.
  stof: { rough: 0.95, metal: 0, code: `float a = p2.x*3900., b = p2.y*3900.; float fade = 1.-smoothstep(.25,1.2,fwidth(a)+fwidth(b));
float weave = (.5+.5*sin(a))*(.5+.5*sin(b+3.14159*step(0.,sin(a*.5)))) * fade + .3*(1.-fade);
float fold = fb(r*vec3(16.,7.,16.)); hgt = weave*.0004 + fold*.013; tone = .74+.2*weave+.42*(fold-.5)+.16*(n3(r*170.)-.5); rgh = .95;
tone *= 1.-.34*smoothstep(.5,.68,fb(r*11.+4.)); tone += .16*smoothstep(.56,.72,fb(r*17.+21.));` },
  laeder: { rough: 0.6, metal: 0, code: `float c = fb(r*150.), big = fb(r*13.); hgt = c*.0011+big*.004; tone = .68+.5*c+.35*(big-.5); rgh = .72-.25*c;
float crack = smoothstep(.05,.0,abs(fb(r*92.+6.)-.48))*(1.-smoothstep(.002,.006,fwidth(r.x)+fwidth(r.y)+fwidth(r.z))), worn = smoothstep(.54,.72,fb(r*19.+2.)), dark = smoothstep(.54,.7,fb(r*9.+11.));
hgt -= crack*.0006; tone = tone*(1.-.38*dark)*(1.-.45*crack)+.24*worn; rgh += .1*dark-.14*worn;` },
  ringe: { rough: 0.42, metal: 0.9, code: `vec2 g = p2*vec2(88.,112.); g.x += .5*mod(floor(g.y),2.); vec2 c = fract(g)-.5; float fade = 1.-smoothstep(.3,.9,fwidth(g.x)+fwidth(g.y));
float ring = 1.-smoothstep(.09,.2,abs(length(c)-.36)); float dirt = fb(r*20.); float far = mix(n3(r*320.),.5,smoothstep(1.,3.,fwidth(g.x))); hgt = ring*.0026*fade+far*.0012*(1.-fade); tone = mix(.35+.4*far,mix(.1,1.05,ring),fade)*(.75+.5*dirt); rgh = mix(.62,.38+.2*dirt,fade);` },
  plade: { rough: 0.32, metal: 1, code: `float sc = n3(r*vec3(900.,60.,900.)), d = fb(r*22.), big = fb(r*8.); hgt = big*.0035+d*.0006; tone = .82+.2*sc*d+.25*(big-.5); rgh = .24+.32*d+.08*sc;
// Buler, ridser, snavs og rust. Rusten sidder mest ved kanterne; lyst stål, sølv og sortlakeret stål ruster næsten ikke.
float near = 1.-smoothstep(.002,.007,fwidth(r.x)+fwidth(r.y)+fwidth(r.z)), lum = dot(diffuse,vec3(.33)), grime = smoothstep(.42,.66,big);
vec3 q = vec3(r.x*.8+r.y*.6, r.y*.8-r.x*.6+r.z*.5, r.z*.87-r.y*.5)+.03*(d-.5); float dent = smoothstep(.5,1.,n3(q*27.));
float scratch = max(smoothstep(.03,.0,abs(n3(q*vec3(240.,17.,240.)+3.)-.5)),smoothstep(.026,.0,abs(n3(q*vec3(40.,210.,160.)+8.)-.5)))*smoothstep(.46,.62,n3(r*24.+9.))*near;
float rust = smoothstep(.56,.74,fb(q*58.+7.)+.22*(d-.5)+.3*(big-.5)+.16*smoothstep(.02,.4,vTrim))*(1.-smoothstep(.2,.45,lum))*smoothstep(.02,.07,lum);
hgt -= dent*.004+scratch*.0002; hgt += rust*.0005*n3(r*260.); tone = tone*(1.-.45*grime)+.3*scratch; rgh += .24*grime+.3*rust-.08*scratch;
mtl = 1.-.85*rust-.3*grime; st = .75*rust; stain = mix(vec3(.06,.026,.014),vec3(.16,.066,.026),n3(r*190.));` },
  pels: { rough: 1, metal: 0, code: `float s = n3(vec3(r.x*620.,r.y*130.,r.z*620.)), c = fb(r*70.); hgt = s*.0045+c*.007; tone = .45+.6*s+.45*(c-.4); rgh = 1.;` },
  horn: { rough: 0.45, metal: 0, code: `float s = fb(r*vec3(60.,240.,60.)); hgt = s*.0018; tone = .55+.7*s; rgh = .4+.2*s;` },
};
export function gearMaterial(stuff: Stuff): THREE.MeshStandardMaterial {
  const d = STUFF[stuff];
  const mat = new THREE.MeshStandardMaterial({ roughness: d.rough, metalness: d.metal, side: THREE.DoubleSide });
  mat.defines = { STUFF: stuff.length * 100 + stuff.charCodeAt(0) };
  mat.customProgramCacheKey = () => `udstyr-${stuff}`;
  const trim = { value: new THREE.Color() };
  mat.userData.trim = trim;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTrim = trim;
    s.vertexShader = s.vertexShader.replace("void main() {", "attribute float aTrim; varying vec3 vRest; varying vec3 vRestN; varying float vTrim;\nvoid main() {\nvRest = position; vRestN = normal; vTrim = aTrim;");
    s.fragmentShader = s.fragmentShader.replace("void main() {", `varying vec3 vRest; varying vec3 vRestN; varying float vTrim; uniform vec3 uTrim;${NOISE}\nvoid main() {
vec3 r = vRest, an = abs(vRestN); vec2 p2 = an.x>an.y&&an.x>an.z ? r.zy : an.y>an.z ? r.xz : r.xy; float hgt=0., tone=1., rgh=.5, mtl=1., st=0.; vec3 stain=vec3(0.);
{ ${d.code} }`)
      .replace("#include <map_fragment>", "float tr = smoothstep(.35,.65,vTrim); diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, tr) * mix(tone, max(tone,.6), tr);\nfloat mud = smoothstep(.42,.04,r.y)*smoothstep(.38,.62,fb(r*23.+14.))*.7;\ndiffuseColor.rgb = mix(mix(diffuseColor.rgb, stain, st*(1.-tr)), vec3(.062,.044,.028)*(.7+.6*n3(r*130.)), mud);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(rgh, .94, mud);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metalness * mix(mtl, .1, mud);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = bumped(normal, -vViewPosition, hgt, 1.);\nif (!gl_FrontFacing) diffuseColor.rgb *= .45;");
  };
  return mat;
}

export function paintSkin(u: SkinUniforms, r: Recipe, muscle: number) {
  u.uSkin.value.set(r.skin);
  u.uCloth.value.set(r.cloth);
  u.uHair.value.set(r.hairColor);
  u.uLip.value = r.lips;
  u.uFreckle.value = r.freckles;
  u.uAge.value = r.age;
  u.uStubble.value = r.beard === "stubbe" ? 1 : r.beard === "ingen" ? 0 : 0.55;
  u.uMuscle.value = Math.min(1, muscle);
}
