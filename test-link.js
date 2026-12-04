const fs=require('fs'),assert=require('assert');
let cfg={GridResize:false};global.readConfig=(k,d)=>k in cfg?cfg[k]:d;global.KWin={MaximizeArea:2};global.registerShortcut=()=>{};
const sig=()=>{const f=[];return{connect:x=>f.push(x),emit:(...a)=>f.forEach(x=>x(...a))}};
let timers=[];global.QTimer=function(){this.timeout=sig();this.start=()=>timers.push(this)};const settle=()=>{const t=timers;timers=[];t.forEach(x=>x.timeout.emit())};
const out={name:'S'},desk={},stack=[];
global.workspace={currentDesktop:desk,currentActivity:'a',screens:[out],get stackingOrder(){return stack},windowList:()=>stack,windowAdded:sig(),windowRemoved:sig(),windowActivated:sig(),clientArea:()=>({x:0,y:0,width:1108,height:1800})};
let n=0;const W=(x,y,w,h,o={})=>{let g={x,y,width:w,height:h};const r={internalId:'w'+(++n),normalWindow:true,fullScreen:false,_m:false,get minimized(){return this._m},set minimized(v){if(v!==this._m){this._m=v;this.minimizedChanged.emit()}},minimizedChanged:sig(),maximizeMode:0,resizeable:true,minimizable:true,moveable:true,deleted:false,resourceClass:'app',resourceName:'app',minSize:{width:0,height:0},maxSize:{width:1e6,height:1e6},output:out,desktops:[desk],activities:[],resize:false,interactiveMoveResizeStarted:sig(),interactiveMoveResizeStepped:sig(),interactiveMoveResizeFinished:sig(),get frameGeometry(){return g},set frameGeometry(v){g={x:v.x,y:v.y,width:v.width,height:Math.max(v.height,0)}},};Object.assign(r,o);stack.push(r);workspace.windowAdded.emit(r);return r};
const src=fs.readFileSync(process.env.TARGET||__dirname+'/package/contents/code/main.js','utf8');(0,eval)(src);
const G=w=>{const g=w.frameGeometry;return[g.x,g.y,g.width,g.height]};
const drag=(w,steps,{cancel=false,move=false}={})=>{const s={...w.frameGeometry};w.resize=!move;w.interactiveMoveResizeStarted.emit();for(const g of steps){const r={x:g[0],y:g[1],width:g[2],height:g[3]};w.frameGeometry=r;w.interactiveMoveResizeStepped.emit(r)}if(cancel)w.frameGeometry=s;w.resize=false;w.interactiveMoveResizeFinished.emit();settle()};
const reset=()=>{stack.length=0};
// 上へ広げる → 上の窓が縮む。下へ縮める → 伸びる
let o=W(0,27,1108,473),b=W(0,500,1108,900);drag(b,[[0,480,1108,920],[0,400,1108,1000]]);assert.deepEqual(G(o),[0,27,1108,373]);assert.deepEqual(G(b),[0,400,1108,1000]);
drag(b,[[0,600,1108,800]]);assert.deepEqual(G(o),[0,27,1108,573]);
// 逆: 上の窓の下端
drag(o,[[0,27,1108,200]]);assert.deepEqual(G(b),[0,227,1108,1173]);
// 帯まで → 最小化し、その分まで広がる。戻した大きさは始めの形
drag(b,[[0,60,1108,1340]]);assert.equal(o.minimized,true);assert.deepEqual(G(b),[0,27,1108,1373]);o.minimized=false;assert.deepEqual(G(o),[0,27,1108,200]);o.frameGeometry={x:5,y:5,width:300,height:300};o.minimized=true;o.minimized=false;assert.deepEqual(G(o),[5,5,300,300]);o.minimized=true;
drag(b,[[0,500,1108,900]]);assert.equal(o.minimized,true); // 縮めても勝手に戻らない
// アプリの最小で止まり、行き過ぎた境目は戻る（帯まで届かない）
reset();o=W(0,27,1108,473,{minSize:{width:0,height:300}});b=W(0,500,1108,900);drag(b,[[0,200,1108,1200]]);assert.deepEqual(G(o),[0,27,1108,300]);assert.deepEqual(G(b),[0,327,1108,1073]);assert.equal(o.minimized,false);
drag(b,[[0,50,1108,1350]]);assert.equal(o.minimized,true);assert.deepEqual(G(b),[0,27,1108,1373]);
// Esc で取り消し・移動・離れた窓・Zoom・全画面・別デスクトップ
reset();o=W(0,27,1108,473);b=W(0,500,1108,900);drag(b,[[0,40,1108,1360]],{cancel:true});assert.deepEqual([G(o),o.minimized],[[0,27,1108,473],false]);
drag(b,[[0,300,1108,900]],{move:true});assert.deepEqual(G(o),[0,27,1108,473]);
for(const x of[{resourceClass:'zoom'},{resourceName:'Zoom Workplace'},{fullScreen:true},{minimized:true},{desktops:[{}]},{maximizeMode:3},{resizeable:false},{output:{name:'T'}}]){reset();o=W(0,27,1108,473,x);b=W(0,500,1108,900);drag(b,[[0,300,1108,1100]]);assert.deepEqual(G(o),[0,27,1108,473],JSON.stringify(Object.keys(x)))}
reset();o=W(0,27,1108,473);b=W(0,500,1108,900,{resourceClass:'us.zoom.Zoom'});drag(b,[[0,300,1108,1100]]);assert.deepEqual(G(o),[0,27,1108,473]);
reset();o=W(0,27,1108,460);b=W(0,500,1108,900);drag(b,[[0,300,1108,1100]]);assert.deepEqual(G(o),[0,27,1108,460]);
// 同じ境目を共有する窓は全部（向かいも、同じ側の隣も）。後ろに隠れた窓は動かない
reset();let p=W(0,27,400,473),q=W(400,27,708,473);b=W(0,500,1108,900);drag(b,[[0,400,1108,1000]]);assert.deepEqual([G(p),G(q)],[[0,27,400,373],[400,27,708,373]]);
drag(p,[[0,27,400,300]]);assert.deepEqual([G(p),G(q),G(b)],[[0,27,400,300],[400,27,708,300],[0,327,1108,1073]]); // 片方の下端を動かすと、下の窓も隣も
drag(q,[[300,27,808,300]]);assert.deepEqual([G(p),G(b)],[[0,27,300,300],[0,327,1108,1073]]); // 左右の境目は 2 枚だけ
q.minSize={width:0,height:200};drag(b,[[0,100,1108,1300]]);assert.deepEqual([G(p)[3],G(q)[3],G(b)],[200,200,[0,227,1108,1173]]); // 片方の最小で、境目が戻って揃う
drag(b,[[0,60,1108,1340]]);assert.deepEqual([p.minimized,q.minimized,G(b)],[true,true,[0,27,1108,1373]]);
reset();p=W(0,27,400,473);q=W(400,27,708,473);b=W(0,500,400,900);const b2=W(400,500,708,900);drag(b,[[0,400,400,1000]]);assert.deepEqual([G(p),G(q),G(b2)],[[0,27,400,373],[400,27,708,473],[400,500,708,900]]); // 十字に並ぶときは、その列だけ
reset();p=W(0,27,1108,473);q=W(0,27,1108,473);b=W(0,500,1108,900);drag(b,[[0,400,1108,1000]]);assert.deepEqual([G(p)[3],G(q)[3]],[473,373]);
// 左右、角（2 辺）、帯
reset();p=W(0,27,500,800);q=W(500,27,608,800);drag(q,[[300,27,808,800]]);assert.deepEqual(G(p),[0,27,300,800]);drag(p,[[0,27,660,800]]);assert.deepEqual(G(q),[660,27,448,800]);
drag(p,[[0,27,1050,800]]);assert.equal(q.minimized,true);assert.deepEqual(G(p),[0,27,1108,800]);
reset();o=W(300,27,808,473);p=W(0,500,300,900);b=W(300,500,808,900);drag(b,[[200,400,908,1000]]);assert.deepEqual([G(o),G(p)],[[300,27,808,373],[0,500,200,900]]);
// 大きさの上限・途中で閉じた相手
reset();o=W(0,27,1108,473,{maxSize:{width:1e6,height:500}});b=W(0,500,1108,900);drag(b,[[0,700,1108,700]]);assert.equal(G(o)[3],500);
reset();o=W(0,27,1108,473);b=W(0,500,1108,900);b.resize=true;b.interactiveMoveResizeStarted.emit();b.interactiveMoveResizeStepped.emit({x:0,y:400,width:1108,height:1000});o.deleted=true;b.interactiveMoveResizeFinished.emit();settle();
// 離した直後にまたつかんだら、前の後始末はしない
reset();o=W(0,27,1108,473);b=W(0,500,1108,900);b.resize=true;b.interactiveMoveResizeStarted.emit();b.frameGeometry={x:0,y:50,width:1108,height:1350};b.interactiveMoveResizeStepped.emit(b.frameGeometry);b.interactiveMoveResizeFinished.emit();b.interactiveMoveResizeStarted.emit();settle();assert.equal(o.minimized,false);
// 空きに収める（画像の形: 上に Konsole、左に Obsidian、下に Brave、右が空き。後ろに全面の窓）
reset();let back_=W(0,0,1108,1800),top_=W(0,0,1108,200);o=W(0,200,600,500);b=W(0,700,1108,1100);const me=W(50,50,400,300);workspace.activeWindow=me;workspace.cursorPos={x:900,y:400};out.geometry={x:0,y:0,width:1108,height:1800};
fit();assert.deepEqual(G(me),[600,200,508,500]);timers=[];
workspace.cursorPos={x:100,y:300};fit();assert.deepEqual(G(me),[600,200,508,500]); // マウスの下が空きでなければ一番広い空き
reset();const alone=W(50,50,400,300);workspace.activeWindow=alone;fit();assert.deepEqual(G(alone),[0,0,1108,1800]);
reset();W(0,0,1108,1800);const full=W(50,50,400,300);workspace.activeWindow=full;fit();assert.deepEqual(G(full),[50,50,400,300]); // 空きが無ければ動かない
// マウスで運んだ直後の最初の矢印は、運んだ先の空きに収める。2 回目は普通
reset();o=W(0,0,600,700);b=W(0,700,1108,1100);const cm=W(620,50,300,300,{move:false});workspace.activeWindow=cm;workspace.cursorPos={x:700,y:60};
cm.move=true;cm.interactiveMoveResizeStarted.emit();cm.interactiveMoveResizeFinished.emit();cm.move=false;press('L');assert.deepEqual(G(cm),[600,0,508,700]);press('D');assert.ok(G(cm)[1]>700&&G(cm)[2]===1108);
cm.frameGeometry={x:620,y:50,width:300,height:300};timers.forEach(t=>t.timeout.emit());timers=[];cm.frameGeometry={x:621,y:90,width:300,height:300};press('L');assert.equal(G(cm)[0],0); // 運んでいなければ普通の半分
// マス目に揃える（連動ごと）。読み直して GridResize を有効に
cfg={};(0,eval)(src);reset();const ln=linesOf(workspace.clientArea(),'S');const on=(v,a)=>ln[a].some(x=>Math.abs(x-v)<1);
o=W(0,0,1108,600);b=W(0,600,1108,1200);drag(b,[[0,413,1108,1387]]);assert.ok(on(G(b)[1],'y'),G(b));assert.equal(G(o)[1]+G(o)[3],G(b)[1]);assert.equal(G(b)[1]+G(b)[3],1800);
const f1=W(100,50,400,300);reset();stack.push(f1);drag(f1,[[100,50,463,377]]);assert.ok(on(100+G(f1)[2],'x')&&on(50+G(f1)[3],'y'));assert.deepEqual(G(f1).slice(0,2),[100,50]); // 1 枚でも、動かした端だけ
drag(f1,[[100,50,90,40]],{cancel:true});drag(f1,[[300,300,400,300]],{move:true});assert.deepEqual(G(f1),[300,300,400,300]); // 移動は揃えない
const z=W(100,50,400,300,{resourceClass:'zoom'});drag(z,[[100,50,463,377]]);assert.deepEqual(G(z),[100,50,463,377]);
reset();o=W(0,0,1108,600,{minSize:{width:0,height:350}});b=W(0,600,1108,1200);drag(b,[[0,200,1108,1600]]);assert.ok(on(G(b)[1],'y')&&G(b)[1]>=350);assert.equal(G(o)[3],G(b)[1]); // 最小で止まるときも線の上
drag(b,[[0,30,1108,1770]]);assert.equal(o.minimized,true);assert.deepEqual(G(b),[0,0,1108,1800]);
reset();hidden=[];const r1=W(0,0,300,300),r2=W(0,0,300,300),r3=W(0,0,300,300,{skipTaskbar:true}),r4=W(0,0,300,300,{desktops:[{}]}),r5=W(0,0,300,300);[r5].forEach(w=>w._m=true);[r1,r2,r3,r4].forEach(w=>w.minimized=true);
restoreLast();assert.deepEqual([r1.minimized,r2.minimized,workspace.activeWindow===r2],[true,false,true]);r2.minimized=true;r1.minimized=false;r1.minimized=true;restoreLast();assert.equal(r1.minimized,false);restoreLast();assert.equal(r2.minimized,false);restoreLast();assert.equal(r5.minimized,false);restoreLast();assert.deepEqual([r3.minimized,r4.minimized],[true,true]);
reset();workspace.cursorPos={x:0,y:0};const top=W(0,0,1108,600),ob=W(0,600,1108,500),br=W(0,1400,1108,400);workspace.activeWindow=ob;timers=[];press('D');{const L=linesOf(workspace.clientArea(),'S').y;assert.equal(G(ob)[1]+G(ob)[3],nearestLine(L,1400));}  // 下の空きを Brave の上まで
reset();const ob2=W(0,600,1108,500),t2=W(0,0,1108,600);workspace.activeWindow=ob2;press('D');assert.deepEqual(G(ob2),[0,600,1108,1200]);  // 幅いっぱいで積まれていれば、画面の端まで
reset();const a1=W(0,0,1108,600),a2=W(0,600,1108,1200);workspace.activeWindow=a1;press('D');assert.ok(G(a1)[1]>0);  // 空きが無ければ今までどおり半分
reset();const k3=W(0,0,1108,555),o3=W(0,1040,1108,240),b3=W(0,1280,1108,520);workspace.activeWindow=o3;press('D');{const L=linesOf(workspace.clientArea(),'S').y;assert.deepEqual(G(o3),[0,nearestLine(L,555),1108,1280-nearestLine(L,555)]);}  // 下が詰まっていれば ↓ でも上のすき間を埋める
reset();const o4=W(0,500,1108,300),b4=W(0,1100,1108,300);workspace.activeWindow=b4;press('D');assert.deepEqual(G(b4),[0,1100,1108,700]);press('D');{const L=linesOf(workspace.clientArea(),'S').y,y=nearestLine(L,800);assert.deepEqual(G(b4),[0,y,1108,1800-y]);}  // 宙に浮いた窓: ↓ で画面の端まで、もう一度で上のすき間も
reset();const q1=W(0,0,1108,900),q2=W(0,900,1108,900);drag(q1,[[0,0,1108,1000],[0,0,1108,1175]]);{const L=linesOf(workspace.clientArea(),'S').y,c=L.length-1,y=[L[Math.floor(c*2/3)],L[Math.ceil(c*2/3)]].sort((a,b)=>Math.abs(a-1175)-Math.abs(b-1175))[0];assert.deepEqual(G(q1),[0,0,1108,y]);assert.deepEqual(G(q2),[0,y,1108,1800-y]);}  // 2/3 の近くで離すと 2/3 に
reset();const q3=W(0,0,1108,900),q4=W(0,900,1108,900);drag(q3,[[0,0,1108,1060]]);assert.ok(![900,1200].includes(G(q3)[3]),G(q3));  // 線から遠ければそのまま
{reset();const L=linesOf(workspace.clientArea(),'S').y,c=L.length-1,two=L[Math.round(c*2/3)];const q5=W(0,0,1108,900),q6=W(0,900,1108,900);drag(q5,[[0,0,1108,two-30]]);assert.equal(G(q5)[3],two);assert.ok(on(G(q6)[1],'y'));}  // マス目があれば 2/3 もマス目の線の上
{reset();const L=linesOf(workspace.clientArea(),'S').y;const g1=W(0,0,1108,L[3]),g2=W(0,L[3],1108,200),g3=W(0,L[9]+17,1108,1800-L[9]-17);workspace.activeWindow=g2;press('D');assert.equal(G(g2)[1]+G(g2)[3],L[9]);}  // すき間埋めもマス目の線まで（隣がずれていても）
{reset();const L=linesOf(workspace.clientArea(),'S').y,k=W(0,0,1108,600),bl=W(0,1000,554,800);workspace.activeWindow=bl;press('U');assert.deepEqual(G(bl),[0,nearestLine(L,600),554,1800-nearestLine(L,600)]);press('U');const r=rectOf(['L'],workspace.clientArea(),'S');assert.deepEqual(G(bl),[r.x,r.y,r.width,r.height]);}  // 左下の窓: ↑ で上の窓の手前まで、もう一度で左半分の上まで（2026-12-03）
{reset();const L=linesOf(workspace.clientArea(),'S').y,k=W(0,0,1108,600),bl=W(0,1000,1108,800);W(-2,998,1112,2,{resourceClass:''});W(-2,1800,1112,2,{resourceClass:''});workspace.activeWindow=bl;press('U');assert.deepEqual(G(bl),[0,nearestLine(L,600),1108,1800-nearestLine(L,600)]);}  // 枠の線（持ち主のない細い窓）は窓として数えない（2026-12-03）
console.log('連動も合格');
// 縮めるときは 1/2 を繰り返す。縮めてできた上のすき間を、次の ↓ で埋め戻さない（2026-12-03 本人。直す前は「1 マス下がる → 元に戻る」の繰り返し）
reset();restUntil=0;away=null;timers=[];W(0,0,1108,900);{const br=W(0,900,1108,900,{minSize:{width:500,height:200}});workspace.activeWindow=br;
const hs=[];for(let i=0;i<4&&!br.minimized;i++){press('D');settle();hs.push(G(br)[3])}
assert.ok(hs[1]<hs[0]&&hs[2]<hs[1],'縮み続ける '+hs);assert.equal(br.minimized,true,'最後は最小化 '+hs);assert.equal(G(br)[1]+G(br)[3],1800,'下の端は動かない')}
console.log('縮める ↓ も合格');
// すき間を埋めて画面いっぱいになった窓の ↑ は上半分（埋める前の左半分に戻さない。2026-12-04）
reset();{const f=W(0,0,1108,1800);workspace.activeWindow=f;remember(f,{path:[],placed:{x:0,y:0,width:1108,height:1800},free:{x:50,y:50,width:500,height:500},filled:true,from:['L']});restUntil=0;away=null;press('U');settle();assert.equal(G(f)[2],1108);assert.ok(G(f)[3]<1800&&G(f)[1]===0,G(f));console.log('埋めて全画面 → ↑ は上半分 ok')}
