'use client';

// Helper library injected into every simulation.
// Gemini writes physics logic; these functions handle all drawing.
const PHYSICS_HELPERS = `
// ── Physics Synapse drawing helpers ─────────────────────────────────────
// pvec(ox,oy, vx,vy, r,g,b, label)  — draw a vector arrow
function pvec(ox,oy, vx,vy, r,g,b, lbl) {
  var mag = sqrt(vx*vx+vy*vy);
  if (mag < 1) return;
  stroke(r,g,b); strokeWeight(2.5); fill(r,g,b);
  line(ox,oy, ox+vx,oy+vy);
  push(); translate(ox+vx,oy+vy); rotate(atan2(vy,vx));
  triangle(0,0, -11,-5, -11,5); pop();
  if (lbl) {
    noStroke(); textSize(12); textStyle(BOLD); fill(r,g,b);
    textAlign(LEFT,CENTER); text(lbl, ox+vx+8, oy+vy);
  }
}

// pgrid()  — subtle background grid
function pgrid() {
  stroke(38,38,60); strokeWeight(0.5);
  for (var gx=0; gx<width; gx+=60) line(gx,0,gx,height);
  for (var gy=0; gy<height; gy+=60) line(0,gy,width,gy);
  stroke(55,55,90); strokeWeight(1);
  line(width/2,0,width/2,height);
  line(0,height/2,width,height/2);
}

// plabel(text, x, y, size?)  — white HUD text label
function plabel(t,x,y,sz) {
  noStroke(); fill(230,230,255); textStyle(NORMAL);
  textSize(sz||13); textAlign(LEFT,TOP); text(t,x,y);
}

// pinfo(lines[], x, y)  — semi-transparent readout box
function pinfo(lines,x,y) {
  var lh=17, pad=8;
  var bw=0;
  textSize(12);
  for (var i=0;i<lines.length;i++) bw=max(bw,textWidth(lines[i]));
  bw+=pad*2;
  fill(10,10,20,200); noStroke();
  rect(x,y, bw, lines.length*lh+pad*2, 5);
  fill(200,210,255); textStyle(NORMAL); textSize(12); textAlign(LEFT,TOP);
  for (var j=0;j<lines.length;j++) text(lines[j], x+pad, y+pad+j*lh);
}

// pdot(x, y, r,g,b, radius?)  — filled circle marker
function pdot(x,y,r,g,b,rad) {
  rad=rad||10; fill(r,g,b); noStroke(); ellipse(x,y,rad*2,rad*2);
}

// ptrack(arr, r,g,b, alpha?)  — draw motion trail; arr = [{x,y},…]
function ptrack(pts,r,g,b,a) {
  if (!pts||pts.length<2) return;
  a=a||90; noFill(); stroke(r,g,b,a); strokeWeight(1.5);
  beginShape(); for(var i=0;i<pts.length;i++) vertex(pts[i].x,pts[i].y); endShape();
}

// parc(cx,cy, r, a1,a2, R,G,B, label?)  — angle arc indicator
function parc(cx,cy,r,a1,a2,R,G,B,lbl) {
  noFill(); stroke(R,G,B); strokeWeight(1.5); arc(cx,cy,r*2,r*2,a1,a2);
  if(lbl){ var mid=(a1+a2)/2; fill(R,G,B); noStroke(); textSize(11);
    textAlign(CENTER,CENTER); text(lbl, cx+(r+14)*cos(mid), cy+(r+14)*sin(mid)); }
}
// ── end helpers ──────────────────────────────────────────────────────────
`;

export default function SimulationCanvas({ sketchCode }: { sketchCode: string }) {
  const safeCode = sketchCode.replace(/<\/script>/gi, '<\\/script>');

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  html,body{margin:0;padding:0;background:#0a0a12;overflow:hidden;}
  canvas{display:block;}
</style>
<script src="https://cdn.jsdelivr.net/npm/p5@1.9.0/lib/p5.min.js"></script>
</head>
<body>
<script>
${PHYSICS_HELPERS}
function windowResized(){resizeCanvas(windowWidth,windowHeight);}
// Ensure canvas fills the iframe even if setup() ran before layout settled
window.addEventListener('load', function(){
  if(typeof resizeCanvas==='function' && (width!==windowWidth||height!==windowHeight)){
    resizeCanvas(windowWidth,windowHeight);
  }
});
${safeCode}
</script>
</body>
</html>`;

  return (
    <iframe
      srcDoc={html}
      sandbox="allow-scripts"
      style={{ width: '100%', height: '100%', border: 'none', display: 'block', background: '#0a0a12' }}
      title="Physics simulation"
    />
  );
}
