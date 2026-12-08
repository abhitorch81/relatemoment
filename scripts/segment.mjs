// Merge raw scene cuts into moments (>= MIN seconds), write work/moments.json
import { readFileSync, writeFileSync } from "node:fs";
const MIN = 7, DUR = 596.46;
const cuts = readFileSync("work/scenes.txt","utf8").trim().split("\n").map(Number);
const b = [0]; for (const c of cuts) if (c - b[b.length-1] >= MIN) b.push(c);
if (DUR - b[b.length-1] < MIN) b.pop();
const m = b.map((s,i)=>({idx:i, start:+s.toFixed(2), end:+(b[i+1]??DUR).toFixed(2)}));
writeFileSync("work/moments.json", JSON.stringify(m,null,1));
console.log(m.length, "moments");
