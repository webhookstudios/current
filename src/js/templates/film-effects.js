// Author in short-edge units so a preview and a 4K frame use the same scale.
// Effects operate on premultiplied input and preserve the source silhouette.
const film = (cat,id,name,def,control,body) => ({
  cat,id,name,def,control,
  glsl: `uniform float uSize;
  vec4 fx(vec2 uv) {
    vec4 src = S(uv);
    if (uAmt <= 0.0 || src.a <= 0.0) return src;
    vec3 rgb = src.rgb / src.a;
    float unit = min(uRes.x, uRes.y);
    ${body}
    return vec4(clamp(rgb,0.0,1.0)*src.a,src.a);
  }`,
});

export const filmEffects = [
  film('Textures','cotton-stock','Cotton Paper',.56,'Fiber size',`
    vec2 p = uv*uRes/unit * (530.0/uSize);
    // Intersect two directions of short fibers over a coarser pulp pattern.
    vec2 q = mat2(.8,.6,-.6,.8)*p;
    float fibers = noise(q*vec2(.17,1.38)) + noise(p*vec2(1.42,.23)) - 1.0;
    float pulp = noise(p*.12) + noise(q*.47) - 1.0;
    float tooth = fibers*.17 + pulp*.11;
    rgb += uAmt*(vec3(tooth) + vec3(.026,.009,-.032))*(.48+.52*luma(rgb));
  `),
  film('Textures','negative-grain','35 mm Grain',.46,'Grain size',`
    vec2 p = uv*uRes/unit * (690.0/uSize);
    // Fixed emulsion cadence. Pausing or seeking back gives the same grain.
    float frame = floor(uTime*24.0+.0001);
    vec2 shift = vec2(mod(frame*17.0,997.0),mod(frame*37.0,991.0));
    float y = luma(rgb);
    float density = .12 + .88*4.0*y*(1.0-y);
    float grain = noise(p+shift)+noise(p*1.71-shift)-1.0;
    rgb += vec3(grain*.24*uAmt*density);
  `),
  film('Cinematic','film-halation','Highlight Halation',.65,'Radius',`
    float spill = 0.0;
    for (int i=0;i<24;i++){
      float f = (float(i)+.5)/24.0;
      float a = float(i)*2.399963;
      vec2 d = vec2(cos(a),sin(a))*unit/uRes*(.002+.034*f*f)*uSize;
      vec3 neighbor = S(uv+d).rgb;
      spill += smoothstep(.62,.97,luma(neighbor))*inside(uv+d);
    }
    // Only the darker side of a bright edge receives the red reflection.
    vec3 glow = vec3(1.0,.215,.055)*spill/24.0;
    rgb += (1.0-rgb)*glow*uAmt*1.65*(1.0-smoothstep(.45,.91,luma(rgb)));
  `),
  film('Cinematic','lens-streak','Anamorphic Streaks',.67,'Reach',`
    vec3 energy = vec3(0.0);
    for (int i=1;i<=24;i++){
      float f = float(i)/24.0;
      vec2 d = vec2(.23*uSize*unit/uRes.x*f*f,0.0);
      vec3 a = S(uv+d).rgb*inside(uv+d);
      vec3 b = S(uv-d).rgb*inside(uv-d);
      energy += (a*smoothstep(.66,.96,luma(a))+b*smoothstep(.66,.96,luma(b)))*(1.0-f);
    }
    float dark = 1.0-smoothstep(.48,.96,luma(rgb));
    rgb += (1.0-rgb)*vec3(.36,.71,1.0)*energy*(uAmt*.15*dark);
  `),
  film('Textures','linen-weave','Linen Weave',.48,'Thread size',`
    vec2 p = uv*uRes/unit*(145.0/uSize);
    vec2 thread = p + .13*vec2(noise(p*vec2(.6,.06)),noise(p*vec2(.05,.6)));
    vec2 ridge = sin(fract(thread)*PI);
    float over = mod(floor(thread.x)+floor(thread.y),2.0);
    float weave = mix(ridge.x,ridge.y,over)*.65 + ridge.x*ridge.y*.35;
    float fiber = noise(p*vec2(4.0,.17))+noise(p*vec2(.21,4.0))-1.0;
    rgb += uAmt*(.29*(weave-.56)+.075*fiber)*(.24+rgb*.76);
  `),
  film('Textures','pressed-metal','Brushed Metal',.58,'Brush size',`
    vec2 p = uv*uRes/unit*(650.0/uSize);
    float lines = noise(p*vec2(.013,1.0)) + noise(p*vec2(.045,2.6)) - 1.0;
    float polish = .5+.5*cos(uv.x*7.0+uv.y*1.2);
    vec3 steel = mix(rgb,vec3(luma(rgb)),.46)*vec3(.96,.99,1.03);
    rgb = mix(rgb,steel+lines*.23+(polish-.5)*.14,uAmt);
  `),
  film('Textures','print-dots','Offset Halftone',.72,'Dot size',`
    vec2 p = uv*uRes/unit*(84.0/uSize);
    vec2 q = mat2(.866,.5,-.5,.866)*p;
    float r = length(fract(q)-.5);
    float ink = sqrt(max(0.0,1.0-luma(rgb)))*.631;
    float aa = min(.23,48.0/(unit*uSize));
    float dotInk = 1.0-smoothstep(ink-aa,ink+aa,r);
    rgb = mix(rgb,mix(vec3(1.0,.977,.904),rgb*.44,dotInk),uAmt);
  `),
  film('Cinematic','lens-prism','Edge Dispersion',.45,'Spread',`
    vec2 p = uv-.5;
    vec2 offset = p*dot(p,p)*.034*uAmt*uSize;
    vec4 red = S(uv+offset), blue = S(uv-offset);
    if(red.a>.001) rgb.r = red.r/red.a;
    if(blue.a>.001) rgb.b = blue.b/blue.a;
  `),
  film('Cinematic','star-aperture','Aperture Stars',.57,'Ray length',`
    float sum = 0.0;
    for(int i=0;i<6;i++){
      float a = .25+float(i)*PI/3.0;
      vec2 dir = vec2(cos(a),sin(a))*unit/uRes*.105*uSize;
      for(int j=1;j<=10;j++){
        float r = float(j)/10.0;
        vec2 q = uv+dir*r*r;
        sum += smoothstep(.78,1.0,luma(S(q).rgb))*inside(q)*(1.0-r);
      }
    }
    rgb += (1.0-rgb)*vec3(1.0,.86,.66)*sum*uAmt*.115;
  `),
  film('Cinematic','iris-falloff','Portrait Focus',.66,'Focus area',`
    vec2 p = (uv-.5)*uRes/unit;
    float blur = smoothstep(.17*uSize,.17*uSize+.43,length(p))*uAmt;
    vec3 light = vec3(0.0);
    float weight = 0.0;
    for(int i=0;i<32;i++){
      float a = float(i)*2.399963;
      vec2 d = vec2(cos(a),sin(a))*sqrt(float(i)/32.0)*unit/uRes*.023*blur;
      vec4 v = S(uv+d);
      light += v.rgb*v.rgb;
      weight += v.a*v.a;
    }
    rgb = sqrt(light/max(weight,.00001));
  `),
];
