// Authored colour cues for the standard 162-frame Flare only. The coefficients
// below position colours on an illustration palette, never physiological units.
export const regions=[
  ['deltoids','三角肌'],['serratus','前锯肌'],['triceps','肱三头肌'],['forearms','前臂肌群'],
  ['pectorals','胸肌'],['obliques','腹外斜肌'],['erectors','竖脊肌群'],['glutes','臀肌'],
  ['hip-flexors','髋屈肌群'],['quadriceps','股四头肌'],['hamstrings','腘绳肌'],['calves','小腿肌群'],
  ['scapular','肩胛肌群'],['rotator-cuff','肩袖'],['biceps','上臂前群'],['hip-rotators','髋旋转肌群'],['adductors','内收肌群']
];
export function regionIndex(group,sign){
  const i=regions.findIndex(r=>r[0]===group);
  return i<0?0:1+i+(sign<0?regions.length:0);
}
export function colourTrack(frames){
  const N=frames.length;
  if(N!==162)throw Error('Expected the approved 162-frame Flare');
  const palette=['#2858a6','#139dda','#17d6c3','#f7dc63','#ff9739','#ff504a'];
  const curve=frames.map((_,f)=>{
    function cue(at,r){
      const d=Math.abs(f-at);
      return .5+.5*Math.cos(Math.PI*Math.min(1,Math.min(d,N-d)/r));
    }
    const front=cue(77,40),rear=cue(0,35);
    const open=cue(76,24)+cue(0,26);
    const relay=cue(81,15)+cue(0,15);
    const row=[.06];
    for(const s of [0,1]){
      // Ease the contact change across a short interval on both sides.
      let support=0;
      for(let k=-7;k<=7;k++)support+=frames[(f+k+N)%N].lock[s]*(8-Math.abs(k))/64;
      const high=cue(s?120:41,35),sweep=cue(s?45:103,36);
      const rise=cue(s?64:134,29),reach=cue(s?130:35,31);
      const brace=cue(s?53:115,40);
      const chest=support*(1-.3*relay);
      const shade={
        deltoids:.19+.64*chest+.22*reach+.11*relay,
        serratus:.14+.64*support+.15*relay,
        triceps:.09+.84*chest+.05*reach,
        forearms:.09+.70*support+.13*relay,
        pectorals:.16+.35*support+.17*front,
        obliques:.35+.33*brace+.28*front+.08*open,
        erectors:.28+.32*rear+.18*support+.12*rise,
        glutes:.34+.39*open+.22*rise+.1*high,
        'hip-flexors':.22+.38*high+.34*front+.1*sweep,
        quadriceps:.34+.35*high+.14*sweep+.29*rise+.12*open,
        hamstrings:.16+.32*sweep+.16*rear+.2*rise,
        calves:.12+.12*high+.19*sweep+.08*rise,
        scapular:.16+.52*support+.16*reach+.1*relay,
        'rotator-cuff':.24+.47*support+.12*reach,
        biceps:.11+.15*support+.22*reach,
        'hip-rotators':.24+.3*rise+.17*sweep+.12*open,
        adductors:.17+.21*sweep+.14*open
      };
      for(const [id] of regions)row.push(+Math.min(1,shade[id]).toFixed(4));
    }
    return row;
  });
  return {regions,palette,curve};
}
