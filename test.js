const fs=require('fs'),assert=require('assert');
const keys={};let active,reserve='';global.readConfig=()=>reserve;const mk=(n,x,y,w,h)=>({name:n,geometry:{x,y,width:w,height:h}});
const A=mk('DP-7',0,702,1969,1108),B=mk('DP-8',1969,0,1108,1969);const areas={'DP-7':{x:0,y:730,width:1969,height:1024},'DP-8':{x:1969,y:27,width:1108,height:1896}};
const win=(o={})=>{let g={x:200,y:800,width:700,height:500};const w={internalId:'i'+Math.random(),normalWindow:true,fullScreen:false,minimized:false,resizeable:true,moveable:true,maximizeMode:0,tile:null,minSize:{width:100,height:100},get frameGeometry(){return g},set frameGeometry(v){g={...v}},get output(){return g.x>=1969?B:A},setMaximize(){this.maximizeMode=0},...{}};return Object.assign(w,o)};
global.KWin={MaximizeArea:2};global.QTimer=function(){this.timeout={connect:f=>this.f=f};this.start=()=>this.f()};const nosig={connect(){}};global.workspace={stackingOrder:[],windowList:()=>[],windowAdded:nosig,windowActivated:{connect:f=>global.activated=f},get activeWindow(){return active},currentDesktop:{},screens:[A,B],clientArea:(k,o)=>areas[o.name],windowRemoved:{connect(){}}};global.registerShortcut=(n,t,k,f)=>keys[k]=f;

global.workspace.sendClientToScreen=(w,o)=>{w.frameGeometry={x:o.geometry.x+50,y:o.geometry.y+50,width:700,height:500}};
(0,eval)(fs.readFileSync(process.env.TARGET||__dirname+'/package/contents/code/main.js','utf8'));
const go=s=>s.split(' ').forEach(k=>keys['Meta+'+k]()),G=()=>active.frameGeometry,sum=r=>r.x+r.width;
const full=n=>areas[n];
active=win();go('Up');assert.deepEqual(G(),full('DP-7'));go('Down');const dn={...G()};assert.equal(dn.y+dn.height,1754);go('Left');assert.equal(G().x,0);assert.equal(G().height,dn.height);go('Shift+Right');assert.equal(sum(G()),1969);
go('Shift+Backspace');assert.deepEqual(G(),dn);go('Shift+Backspace');assert.deepEqual(G(),full('DP-7'));go('Shift+Backspace');assert.deepEqual(G(),{x:200,y:800,width:700,height:500});
active=win();go('Left Shift+Right Shift+Right');assert.equal(active.output,B);assert.equal(G().x,1969);go('Shift+Left');assert.equal(active.output,A);assert.equal(sum(G()),1969);
active=win();go('Shift+Right');assert.equal(active.output,B); // 自由な窓は隣の画面へ
active=win();go('Left');active.frameGeometry={x:50,y:760,width:985,height:900};go('Right');assert.equal(sum(G()),1969);
active=win({fullScreen:true});go('Up');assert.equal(G().x,200);
{const oth=win({desktops:[],activities:[]});active=win({minSize:{width:360,height:294},minimizable:true,desktops:[],activities:[]});workspace.stackingOrder=[active,oth];
go('Down Right Down');assert.ok(G().height>=294&&Math.abs(G().y+G().height-1754)<1,JSON.stringify(G()));for(let i=0;i<4&&!active.minimized;i++)go('Down');assert.equal(active.minimized,true);restUntil=0;
active=win({minSize:{width:560,height:80},minimizable:true,desktops:[],activities:[]});active.frameGeometry={x:2000,y:300,width:600,height:400};oth.frameGeometry={x:2000,y:30,width:300,height:300};workspace.stackingOrder=[active,oth];go('Down Right');assert.equal(active.minimized,false);assert.deepEqual([G().width,Math.round(sum(G()))],[560,3077]);go('Left');assert.equal(G().width,1108);go('Right');go('Right');assert.equal(active.minimized,true);restUntil=0;workspace.stackingOrder=[]}
active=win({maximizeMode:3});active.frameGeometry=areas['DP-7'];go('Down');assert.equal(G().y+G().height,1754);
active=win({minimizable:true,desktops:[],activities:[]});active.frameGeometry={x:2100,y:200,width:500,height:500};for(let i=0;i<12;i++)go('Down');assert.equal(active.minimized,false); // ほかに窓が無ければ最小化しない
const cell=grid(areas['DP-8']).cell;assert.ok(G().height>=cell&&G().height<2*cell,JSON.stringify(G()));const last={...G()};go('Left');assert.ok(G().width>=2*cell);go('Left Left Left');assert.equal(active.minimized,false);assert.ok(G().width>=2*cell-1);
workspace.stackingOrder=[active,win({desktops:[],activities:[]})];workspace.stackingOrder[1].frameGeometry={x:2100,y:200,width:500,height:500};go('Left');assert.equal(active.minimized,true);assert.deepEqual(usualRect(active),{x:2100,y:200,width:500,height:500});active=workspace.stackingOrder[1];const still={...G()};go('Down');assert.deepEqual(G(),still);restUntil=0;go('Down');assert.notDeepEqual(G(),still);workspace.stackingOrder=[];
active=win();go('Down Right Up');const p5={...G()};go('Left');assert.deepEqual([G().x,G().width,G().height],[0,1969,p5.height]);go('Shift+Backspace');
active=win();go('Down Right Up Down');assert.equal(G().y+G().height,1754);assert.equal(G().x,p5.x);go('Left');const p8={...G()};active=win();go('Down');assert.deepEqual(G(),p8);go('Right');const p6={...G()};go('Left');assert.deepEqual(G(),p8);go('Right');assert.deepEqual(G(),p6);go('Up');assert.deepEqual([G().y,G().height],[730,1024]);
active=win();go('Right Left');assert.deepEqual(G(),full('DP-7'));
{const real=Date.now;let clock=real();Date.now=()=>clock;const oth=win({desktops:[],activities:[]});oth.frameGeometry={x:2000,y:30,width:300,height:300};
const hide=(last)=>{clock+=1000;away=null;const w=win({minimizable:true,desktops:[],activities:[]});w.frameGeometry={x:2100,y:200,width:500,height:500};workspace.stackingOrder=[w,oth];active=w;go('Down');for(let i=0;i<12&&!w.minimized;i++)go(last);assert.equal(w.minimized,true);workspace.activeWindow;active=oth;activated(oth);return w};
Object.defineProperty(workspace,'activeWindow',{get:()=>active,set:v=>active=v,configurable:true});
let w=hide('Right');const small={...w.frameGeometry},o0={...oth.frameGeometry};clock+=100;go('Up');assert.equal(w.minimized,false);assert.equal(active,w);assert.deepEqual(reopened[w.internalId],small);assert.deepEqual(oth.frameGeometry,o0);assert.deepEqual(current(w).path[0],'D');
w=hide('Right');clock+=700;activated(oth);clock+=5000;activated(w);go('Up');assert.equal(w.minimized,false); // 時間がたっても、選んでいなければ戻る
w=hide('Right');clock+=1100;activated(oth);go('Up');assert.equal(w.minimized,true);assert.notDeepEqual(oth.frameGeometry,o0); // 選んだ後は、その窓
clock+=1000;w=hide('Right');clock+=1000;go('Left');go('Up');assert.equal(w.minimized,true); // ほかの矢印を使った後も
clock+=1000;w=hide('Up');clock+=100;go('Up');assert.equal(w.minimized,true);clock+=1000;go('Up');assert.equal(w.minimized,false);
Date.now=real;workspace.stackingOrder=[];restUntil=0;away=null}
active=null;go('Up');
// 駒と同じマスの線に乗る・隙間なし・重なりなし（いろいろな画面）
let bad=0,checks=0;const sizes=[[1280,636],[1920,996],[1107,1885],[1969,1023],[2560,1356],[3840,2076],[2160,3756],[7680,4236],[1440,2476]];
for(const rsv of['','X=R2','X=L1B1'])for(const [w,h] of sizes){reserve=rsv;const a={x:7,y:27,width:w,height:h},L=linesOf(a,'X'),tot=(L.x[L.x.length-1]-L.x[0])*(L.y[L.y.length-1]-L.y[0]);
 const rec=p=>{const r=rectOf(p,a,'X');checks++;if(!L.x.includes(r.x)||!L.x.includes(r.x+r.width)||!L.y.includes(r.y)||!L.y.includes(r.y+r.height))bad++;if(p.length<4)for(const [f,s] of[['L','R'],['U','D']]){const A=rectOf([...p,f],a,'X'),C=rectOf([...p,s],a,'X');if(!A||!C){if(A||C)bad++;continue}if(A.width*A.height+C.width*C.height!==r.width*r.height)bad++;rec([...p,f]);rec([...p,s])}};rec([]);
 const f=rectOf([],a,'X');if(f.width*f.height!==tot)bad++}
assert.equal(bad,0);reserve='DP-8=R2';const b=rectOf([],areas['DP-8'],'DP-8');assert.ok(sum(b)<=3077-2*112&&b.x===1969);reserve='へんな設定';assert.deepEqual(rectOf([],areas['DP-8'],'DP-8'),areas['DP-8']);
const g=grid(areas['DP-8']);console.log('全部合格 検査',checks,'/ DP-8',g.cell,g.cols+'x'+g.rows);
// koma が渡したマス目に従う（2026-12-04）。画面の大きさが違う古い記録・壊れた値は無視して自分で計算する
{const prev=global.readConfig;let kg='';global.readConfig=(k,d)=>k==='Koma_DP-8'?kg:(k==='Reserve'?'':d);
 kg='1969,40,110,10,16,1108,1969';const L=linesOf(areas['DP-8'],'DP-8');
 assert.deepEqual(L.x,[1969,2079,2189,2299,2409,2519,2629,2739,2849,2959,3077]);assert.ok(L.y.slice(1,-1).every(y=>(y-40)%110===0));
 assert.deepEqual(cellsFor(areas['DP-8'],'DP-8'),{x:1969,y:40,cell:110,cols:10,rows:16});
 for(const bad of['1969,40,110,10,16,1440,2560','壊れた','1,2,3']){kg=bad;assert.deepEqual(cellsFor(areas['DP-8'],'DP-8'),grid(area(areas['DP-8']),null))}
 global.readConfig=prev;console.log('koma のマス目 ok')}
