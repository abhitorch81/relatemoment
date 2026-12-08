import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const m = JSON.parse(readFileSync("work/moments.json","utf8"));
for (const x of m) {
  const t = ((x.start+x.end)/2).toFixed(2), id = String(x.idx).padStart(3,"0");
  const vf = 'scale=320:-1';
  execFileSync("ffmpeg",["-v","error","-y","-ss",t,"-i","work/source/BigBuckBunny_640x360.m4v","-frames:v","1","-vf",vf,`work/frames/f${id}.jpg`]);
}
import { mkdirSync, copyFileSync, rmSync } from "node:fs";
mkdirSync("public/thumbs", { recursive: true });
for (const x of m) copyFileSync(`work/frames/f${String(x.idx).padStart(3,"0")}.jpg`, `public/thumbs/m${String(x.idx).padStart(2,"0")}.jpg`);
for (let s=0; s<m.length; s+=12) {
  const d = "work/tmp"+(s/12); rmSync(d,{recursive:true,force:true}); mkdirSync(d);
  for (let i=0;i<12 && s+i<m.length;i++) copyFileSync(`work/frames/f${String(s+i).padStart(3,"0")}.jpg`, `${d}/${String(i).padStart(2,"0")}.jpg`);
  execFileSync("ffmpeg",["-v","error","-y","-framerate","1","-i",d+"/%02d.jpg","-vf","tile=4x3","-update","1","-frames:v","1","work/sheet"+(s/12)+".jpg"]);
  rmSync(d,{recursive:true});
}
