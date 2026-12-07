/* Shared studio lighting + ink-outline compositor for all cast sheets (same look as Leo's sheet). */
export function addStudioLighting(THREE, scene, withShadow = false) {
  scene.add(new THREE.HemisphereLight(0xfffaf6, 0xddd6d0, 1.48));
  const key = new THREE.DirectionalLight(0xfffdf9, 1.32);
  key.position.set(-0.9, 3.1, 4.4);
  scene.add(key);
  // soft warm "sun" from the front-right: gives the long, soft floor shadows of the reference sheets
  const sun = new THREE.DirectionalLight(0xffe6cc, 0.28);
  sun.position.set(3.4, 1.15, -1.2);
  if (withShadow) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -3, near: 0.1, far: 20 });
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 6;
  }
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xf6f6ff, 0.9);
  fill.position.set(2.0, 1.5, 3.8);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xfff7f0, 0.38);
  rim.position.set(0.4, 2.5, -3.2);
  scene.add(rim);
}

export function renderWithInkOutlines(THREE, renderer, scene, camera, width, height, outlinePx = 1.45, bgHex = 0xdbd7d4, transparent = false) {
  const beautyRT = new THREE.WebGLRenderTarget(width, height, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const idRT = new THREE.WebGLRenderTarget(width, height, nearest);
  const normalRT = new THREE.WebGLRenderTarget(width, height, nearest);

  renderer.setRenderTarget(beautyRT);
  renderer.setClearColor(bgHex, transparent ? 0 : 1);
  renderer.clear();
  renderer.render(scene, camera);

  const orig = new Map();
  const idCache = new Map();
  const normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  scene.traverse((o) => {
    if (!o.isMesh) return;
    orig.set(o, o.material);
    if (o.userData.noOutline) {
      o.visible = false;
      return;
    }
    const id = o.userData.objectId || 1;
    if (!idCache.has(id)) {
      idCache.set(id, new THREE.MeshBasicMaterial({ color: new THREE.Color(((id * 37) % 255) / 255, ((id * 97) % 255) / 255, ((id * 151) % 255) / 255), side: THREE.DoubleSide }));
    }
    o.material = idCache.get(id);
  });
  renderer.setRenderTarget(idRT);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(scene, camera);

  scene.traverse((o) => {
    if (!o.isMesh || o.userData.noOutline) return;
    if (o.userData.noNormalOutline) {
      o.visible = false;
      return;
    }
    o.material = normalMat;
  });
  renderer.setRenderTarget(normalRT);
  renderer.setClearColor(0x8080ff, 1);
  renderer.clear();
  renderer.render(scene, camera);

  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.noOutline || o.userData.noNormalOutline) o.visible = true;
    if (orig.has(o)) o.material = orig.get(o);
  });

  const post = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    transparent,
    uniforms: {
      tBeauty: { value: beautyRT.texture },
      tId: { value: idRT.texture },
      tNormal: { value: normalRT.texture },
      uTexel: { value: new THREE.Vector2(outlinePx / width, outlinePx / height) },
      uInk: { value: new THREE.Color('#231a17') },
      uTransparent: { value: transparent ? 1 : 0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tBeauty; uniform sampler2D tId; uniform sampler2D tNormal;
      uniform vec2 uTexel; uniform vec3 uInk; uniform float uTransparent; varying vec2 vUv;
      void main(){
        vec4 base = texture2D(tBeauty, vUv);
        vec3 idC = texture2D(tId, vUv).rgb; vec3 nC = texture2D(tNormal, vUv).rgb;
        float eId = 0.0; float eN = 0.0;
        vec2 o[8];
        o[0]=vec2(uTexel.x,0.0); o[1]=vec2(-uTexel.x,0.0); o[2]=vec2(0.0,uTexel.y); o[3]=vec2(0.0,-uTexel.y);
        o[4]=uTexel*0.71; o[5]=vec2(-uTexel.x,uTexel.y)*0.71; o[6]=vec2(uTexel.x,-uTexel.y)*0.71; o[7]=-uTexel*0.71;
        for (int i=0;i<8;i++){
          vec3 a = texture2D(tId, vUv+o[i]).rgb; vec3 b = texture2D(tNormal, vUv+o[i]).rgb;
          eId += step(0.02, length(idC-a)) * (i<4 ? 0.20 : 0.12);
          eN = max(eN, smoothstep(0.45, 0.68, length(nC-b)));
        }
        float ink = clamp(smoothstep(0.05,0.55,eId)*0.86 + eN*0.68, 0.0, 0.88);
        if (uTransparent > 0.5) {
          gl_FragColor = vec4(base.a > 0.01 ? mix(base.rgb, uInk, ink) : uInk, max(base.a, ink));
        } else {
          gl_FragColor = vec4(mix(base.rgb, uInk, ink), 1.0);
        }
        #include <colorspace_fragment>
      }`,
  });
  post.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
  renderer.setRenderTarget(null);
  renderer.setClearColor(bgHex, transparent ? 0 : 1);
  renderer.clear();
  renderer.render(post, cam);
}

export function makeRenderer(THREE, canvas, w, h, transparent = false) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: transparent, premultipliedAlpha: false });
  r.setSize(w, h, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

export function orthoCam(THREE, w, h, frustumH, cx, cy) {
  const a = w / h;
  const c = new THREE.OrthographicCamera((-frustumH * a) / 2, (frustumH * a) / 2, frustumH / 2, -frustumH / 2, 0.1, 50);
  c.position.set(cx, cy, 8);
  c.lookAt(cx, cy, 0);
  return c;
}
