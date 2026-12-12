import {
  addS, bits, boardX, componentRows, connect, decOut, digits, graph, library,
  palette, pinId, pinNames, presets, railIds, regQ, rowY, rowsBottom,
  segmentResistance, simulate, switchPins, validate
} from "./circuit.js";
import { example, parseAssignment } from "./assignments.js";

const $ = id => document.getElementById(id);
const $svg=$("diagram");
let tracedPin=null,hoverPin=null,currentGraph=null,traceLayer=null;
let circuit, simulation, mode="run", selected=null, drag=null, moveSelection=null, switchValues={}, memory={}, sound=null;
$("syntax").textContent=[
 "Assignment format",
 "List switches under Switches (Inputs). Give ICs headings like IC1: SN74HC04.",
 "Use Pin 1 <- X, Pin 2 -> Y, Pin 14 = +5V, and Pin 7 = GND.",
 "Add LED or Buzzer after an output signal. For a CD4511B, list segment pins a–g and point them to a common-cathode display.",
 "",
 "Line commands",
 "title Assignment name","chip ID PART L|R ROW","dip ID PART L|R ROW pin1,pin2,…","switch ID L|R ROW","led|buzzer|display ID L|R ROW [COLOR]",
 "wire FROM -> TO [COLOR] [SIGNAL]","rule ID.PIN EXPR","",
 "Use ID.PIN or L.L.VCC, L.R.GND, etc.","Rules combine input pins using ! & ^ | and (). 0 means LOW.",
 "Known chips add power jumpers automatically. Custom DIP pinouts use explicit supply wiring.",
 "",Object.values(library).map(p=>p.name).join(", ")
].join("\n");
const ns="http://www.w3.org/2000/svg";
function svg(name,attrs={},content){
 const node=document.createElementNS(ns,name);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 if(content!==undefined)node.textContent=content;
 return node;
}
const add=(parent,name,attrs,content)=>parent.appendChild(svg(name,attrs,content));
const rect=(g,x,y,width,height,fill,rx=0,stroke="none")=>add(g,"rect",{x,y,width,height,fill,rx,stroke});
const circle=(g,x,y,r,fill,stroke="none")=>add(g,"circle",{cx:x,cy:y,r,fill,stroke});
const line=(g,x1,y1,x2,y2,stroke,width=1)=>add(g,"line",{x1,y1,x2,y2,stroke,"stroke-width":width,"stroke-linecap":"round"});
const label=(g,x,y,value,attrs={})=>add(g,"text",{x,y,fill:"#a9adb4","font-size":9,...attrs},value);
function railsAt(x,side,voltage){
 return x+(side==="L"?(voltage==="VCC"?29:41):(voltage==="VCC"?349:361));
}
const outputOffset=c=>c.offset??(circuit.key==="adder"?310:195);
function anchorMap(){
 const pins=new Map();
 for(const c of circuit.components){
   const x=boardX[c.board],y=rowY(c.row);
   function put(p,dx,dy,side){pins.set(pinId(c.id,p),{x:x+dx,y:y+dy,board:c.board,side,c,p});}
   if(c.kind==="chip"){
     const list=pinNames(c),half=list.length/2;
     for(const p of list){
       const left=p<=half;
       put(p,left?117:273,(left?p-1:list.length-p)*9.8,left?"L":"R");
     }
   }else if(switchPins(c).length){
     const names=switchPins(c),step=Math.min(32,280/names.length);
     names.forEach((p,i)=>put(p,195+step*(i-(names.length-1)/2),102,i<names.length/2?"L":"R"));
     put("VCC",51,31,"L");put("GND",339,94,"R");
   }else if(c.kind==="display"){
     [..."abcdefg"].forEach((p,i)=>put(p,144+i*17,-2,i<3?"L":"R"));
     put("GND",246,70,"R");
   }else{
     const at=outputOffset(c);
     put("IN",at-29,1,"L");put("GND",at+29,1,"R");
   }
 }
 return pins;
}
function drawBoard(g,name){
 const x=boardX[name];
 label(g,x,28,"BREADBOARD "+(name==="L"?"01":"02"),{fill:"#dfdfdf","font-size":11,"font-weight":700,"letter-spacing":1.5});
 label(g,x+390,28,name==="L"?"LEFT":"RIGHT",{"text-anchor":"end",fill:"#9299a0","font-size":9,"letter-spacing":1});
 rect(g,x,44,390,645,"#1e2023",9,"#393b40");
 rect(g,x+47,48,296,637,"#232528",5);
 rect(g,x+180,49,30,635,"#18191c",4);
 for(const side of ["L","R"])for(const voltage of ["VCC","GND"]){
   const px=railsAt(x,side,voltage),color=voltage==="VCC"?"#a34049":"#395e9b";
   line(g,px,61,px,rowsBottom,color,1.2);
   label(g,px,56,voltage==="VCC"?"+":"−",{"text-anchor":"middle",fill:voltage==="VCC"?"#fa7c83":"#83aafa","font-size":10});
 }
 for(let i=1;i<=63;i++){
   const y=rowY(i);
   if(i%5===0)line(g,x+53,y,x+336,y,"#2b2d31",.65);
   for(const dx of [11,379])label(g,x+dx,y+2.6,String(i),{"text-anchor":"middle",fill:i%5===0?"#adb3bb":"#666c75","font-size":7});
   for(const dx of [29,41,65,78,91,104,117,273,286,299,312,325,349,361])circle(g,x+dx,y,1.55,"#111316","#35383e");
 }
 for(const [i,l] of [..."abcdefghij"].entries())label(g,x+(i<5?65+i*13:273+(i-5)*13),681,l,{"text-anchor":"middle","font-size":7});
}
function keyboardAction(node,fn){
 node.setAttribute("tabindex","0");
 node.setAttribute("role","button");
 node.addEventListener("click",fn);
 node.addEventListener("keydown",event=>{
   if(event.key==="Enter"||event.key===" "){event.preventDefault();fn(event);}
 });
}
function railAnchor(id,ref){
 const [board,side,voltage]=id.split(".");
 return {x:railsAt(boardX[board],side,voltage),y:ref?.y??rowY(31),board,side,rail:true};
}
const routeStep=6,routeCols=161,routeRows=120;
let routed={key:"",paths:[]};
function layoutWireEnds(pins,w){
 const pa=pins.get(w.from),pb=pins.get(w.to);
 return [pa??railAnchor(w.from,pb),pb??railAnchor(w.to,pa)];
}
function segmentResistor(a,b){
 const segment=a.c?.kind==="display"?a:b;
 const decoder=segment===a?b:a;
 if(segment.c?.kind!=="display"||segment.p==="GND"||decoder.c?.type!=="CD4511B"||!decOut.includes(decoder.p))return null;
 return {segment,name:"R"+("abcdefg".indexOf(segment.p)+1)};
}
function resistorConnection(resistor){
 return resistor.name+" ("+segmentResistance+" Ω)";
}
function roundedPath(points){
 points=points.filter((p,i)=>i===0||p.x!==points[i-1].x||p.y!==points[i-1].y);
 const point=p=>p.x+" "+p.y;
 let d="M "+point(points[0]);
 function toward(a,b,r){
   const k=Math.min(.5,r/Math.hypot(b.x-a.x,b.y-a.y));
   return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k};
 }
 for(let i=1;i<points.length-1;i++){
   const a=points[i-1],p=points[i],b=points[i+1];
   if(Math.abs((p.x-a.x)*(b.y-p.y)-(p.y-a.y)*(b.x-p.x))<.01)continue;
   d+=" L "+point(toward(p,a,5))+" Q "+point(p)+" "+point(toward(p,b,5));
 }
 return d+" L "+point(points.at(-1));
}
function wirePort(p){
 if(p.rail)return p;
 if(switchPins(p.c).includes(p.p))return {x:p.x,y:p.y+9};
 if(p.c.kind==="display"&&p.p!=="GND")return {x:p.x,y:p.y-10};
 const direction=p.side==="L"?-1:1;
 return {x:p.x+direction*(p.c.kind==="chip"?55:10),y:p.y};
}
function makeWireGrid(resistors){
 const size=routeCols*routeRows;
 const blocked=new Uint8Array(size),soft=new Uint8Array(size);
 function mark(grid,x,y,w,h){
   for(let iy=Math.max(0,Math.ceil(y/routeStep));iy<routeRows&&iy*routeStep<=y+h;iy++){
     for(let ix=Math.max(0,Math.ceil(x/routeStep));ix<routeCols&&ix*routeStep<=x+w;ix++)grid[iy*routeCols+ix]=1;
   }
 }
 for(const x of Object.values(boardX)){
   mark(soft,x+5,56,13,620);
   mark(soft,x+372,56,13,620);
 }
 for(const c of circuit.components){
   const x=boardX[c.board],y=rowY(c.row);
   if(c.kind==="chip")mark(blocked,x+67,y-6,256,componentRows(c)*9.8+2);
   else if(switchPins(c).length)mark(blocked,x+48,y-6,294,112);
   else if(c.kind==="display")mark(blocked,x+127,y-2,136,89);
   else mark(blocked,x+outputOffset(c)-28,y-8,56,25);
 }
 for(const {segment:{x,y}} of resistors)mark(blocked,x-6,y-27,12,27);
 return {blocked,soft,owners:new Int32Array(size*2),crossings:new Int32Array(size*2)};
}
function pushRoute(heap,state,score){
 let i=heap.length;
 heap.push({state,score});
 while(i){
   const parent=(i-1)>>1;
   if(heap[parent].score<=score)break;
   heap[i]=heap[parent];i=parent;
 }
 heap[i]={state,score};
}
function popRoute(heap){
 const best=heap[0],last=heap.pop();
 if(heap.length){
   let i=0;
   while(2*i+1<heap.length){
     let child=2*i+1;
     if(child+1<heap.length&&heap[child+1].score<heap[child].score)child++;
     if(heap[child].score>=last.score)break;
     heap[i]=heap[child];i=child;
   }
   heap[i]=last;
 }
 return best;
}
function routeOrthogonal(a,b,grid,owner){
 const start=wirePort(a),end=wirePort(b);
 const snap=(value,max)=>Math.min(max,Math.max(2,Math.round(value/routeStep)));
 const sx=snap(start.x,routeCols-3),sy=snap(start.y,routeRows-3);
 const ex=snap(end.x,routeCols-3),ey=snap(end.y,routeRows-3);
 const startCell=sy*routeCols+sx,endCell=ey*routeCols+ex;
 const {blocked,soft,owners,crossings}=grid;
 const distance=new Int32Array(blocked.length*2).fill(0x3fffffff),previous=new Int32Array(distance.length).fill(-1);
 const heap=[],dirs=[[-1,0],[1,0],[0,-1],[0,1]];
 const estimate=(x,y)=>4*(Math.abs(x-ex)+Math.abs(y-ey));
 for(const heading of [0,1]){
   const state=2*startCell+heading;
   distance[state]=0;pushRoute(heap,state,estimate(sx,sy));
 }
 while(heap.length){
   const {state,score}=popRoute(heap),cell=state>>1;
   const x=cell%routeCols,y=Math.floor(cell/routeCols);
   if(score!==distance[state]+estimate(x,y))continue;
   if(cell===endCell){
     const points=[];
     for(let current=state;current>=0;current=previous[current]){
       const node=current>>1;
       points.push({x:(node%routeCols)*routeStep,y:Math.floor(node/routeCols)*routeStep});
       const prior=previous[current];
       if(prior<0)continue;
       const edge=2*Math.min(node,prior>>1)+(current&1);
       if(!owners[edge])owners[edge]=owner;
       if(!crossings[current])crossings[current]=owner;
       if(!crossings[2*(prior>>1)+(current&1)])crossings[2*(prior>>1)+(current&1)]=owner;
     }
     points.reverse();
     return roundedPath([a,start,...points,end,b]);
   }
   for(const [i,[dx,dy]] of dirs.entries()){
     const nx=x+dx,ny=y+dy,next=ny*routeCols+nx,heading=i>>1;
     if(nx<2||nx>routeCols-3||ny<8||ny>routeRows-3||blocked[next]&&next!==endCell)continue;
     const nextState=2*next+heading;
     const edge=2*Math.min(cell,next)+heading,occupied=owners[edge],cross=crossings[2*next+(1-heading)];
     const cost=distance[state]+(occupied===owner?4:10)+(occupied&&occupied!==owner?100:0)
       +(cross&&cross!==owner?16:0)+(soft[next]?12:0)+(heading===(state&1)?0:24);
     if(cost>=distance[nextState])continue;
     distance[nextState]=cost;
     previous[nextState]=state;
     pushRoute(heap,nextState,cost+estimate(nx,ny));
   }
 }
 return roundedPath([a,start,{x:start.x,y:(start.y+end.y)/2},{x:end.x,y:(start.y+end.y)/2},end,b]);
}
function wireRoutes(pins,ends,resistors){
 const key=JSON.stringify([...pins.values()].map(p=>[p.x,p.y]))+JSON.stringify(circuit.wires);
 if(routed.key===key)return routed.paths;
 const grid=makeWireGrid(resistors.filter(Boolean)),{root}=graph(circuit),owners=new Map();
 const paths=circuit.wires.map((w,i)=>{
   const [a,b]=ends[i];
   if(w.tick&&a.board===b.board)return "M "+a.x+" "+a.y+" H "+b.x;
   const net=root(w.from);
   if(!owners.has(net))owners.set(net,owners.size+1);
   const resistor=resistors[i];
   if(!resistor)return routeOrthogonal(a,b,grid,owners.get(net));
   const {segment}=resistor;
   const lead={...segment,y:segment.y-28};
   const path=routeOrthogonal(a===segment?lead:a,b===segment?lead:b,grid,owners.get(net));
   return path+" M "+segment.x+" "+(segment.y-10)+" V "+segment.y;
 });
 routed={key,paths};
 return paths;
}
function drawWires(g,pins){
 const ends=circuit.wires.map(w=>layoutWireEnds(pins,w));
 const resistors=ends.map(([a,b])=>segmentResistor(a,b));
 const paths=wireRoutes(pins,ends,resistors),gutterLabels=[[],[]];
 const paintOrder=[...circuit.wires.keys()].sort((a,b)=>Number(!!circuit.wires[b].tick)-Number(!!circuit.wires[a].tick));
 for(const i of paintOrder){
   const w=circuit.wires[i],value=simulation.values[w.from];
   const color=value===-1?"#ff5965":palette[w.color??"cyan"];
   const high=value===1,path=paths[i];
   const resistor=resistors[i];
   const group=add(g,"g",{"data-wire":i,"data-net":currentGraph.root(w.from),
     ...(resistor?{"data-series":resistorConnection(resistor)}:{})});
   const caption=(w.label?w.label+" · ":"")+w.from+(resistor?" → "+resistorConnection(resistor):"")+" → "+w.to+" · "+stateName(value);
   add(group,"title",{},caption);
   add(group,"path",{d:path,stroke:"#141414","stroke-width":w.tick?3.2:4.6,opacity:.94,fill:"none","stroke-linecap":"round","stroke-linejoin":"round"});
   const signal=add(group,"path",{d:path,stroke:color,"stroke-width":w.tick?1.65:high?2.05:1.55,opacity:w.tick?.9:high||value===-1?.99:.67,fill:"none",class:"wire-signal","stroke-linecap":"round","stroke-linejoin":"round",...(value===undefined?{"stroke-dasharray":"3 3"}:{})});
   const [a,b]=ends[i];
   const hitPath=resistor?path+" "+drawSegmentResistor(group,resistor,color):path;
   if(a.board!==b.board&&w.label&&w.label.length<=14)labelBridge(group,signal,w.label,color,gutterLabels,i);
   if(mode==="move")continue;
   const hit=add(group,"path",{d:hitPath,stroke:"transparent","stroke-width":8,fill:"none","data-ui":"",
     "aria-label":mode==="wire"?"Remove connection "+caption:"Trace "+caption,class:"trace-hit"});
   if(mode==="wire")keyboardAction(hit,()=>{circuit.wires.splice(i,1);refresh();});
   else attachTrace(hit,w.from,!!resistor);
 }
 traceLayer=add(g,"g",{"data-ui":"","pointer-events":"none","aria-hidden":"true"});
}
function drawSegmentResistor(group,resistor,color){
 const {x,y}=resistor.segment;
 const shape="M "+x+" "+(y-28)+" v 2 l -3 2 6 2 -6 2 6 2 -6 2 6 2 -3 2 v 2";
 add(group,"path",{d:shape,fill:"none",stroke:"#141414","stroke-width":4.5,"stroke-linejoin":"round"});
 add(group,"path",{d:shape,fill:"none",stroke:color,"stroke-width":1.6,class:"wire-signal","stroke-linejoin":"round"});
 label(group,x+4,y-17,resistor.name,{"font-size":6.8,fill:"#dce5db",stroke:"#141414",
   "stroke-width":2.2,"paint-order":"stroke","pointer-events":"none"});
 return shape;
}
function labelBridge(group,path,name,color,used,index){
 const length=path.getTotalLength();
 let before=path.getPointAtLength(0);
 const order=index%2?[1,0]:[0,1];
 for(let distance=8;distance<=length;distance+=8){
   const next=path.getPointAtLength(distance);
   if(Math.abs(before.y-next.y)<1){
     for(const column of order){
       const x=column===0?450:510;
       if(x<Math.min(before.x,next.x)||x>Math.max(before.x,next.x)||used[column].some(y=>Math.abs(y-next.y)<11))continue;
       used[column].push(next.y);
       label(group,x,next.y-2.5,name,{"text-anchor":"middle",fill:color,"font-size":7.4,"font-weight":700,
         stroke:"#141414","stroke-width":3.8,"stroke-linejoin":"round","paint-order":"stroke","pointer-events":"none"});
       return;
     }
   }
   before=next;
 }
}
function attachTrace(element,id,keyboard=true){
 element.addEventListener("pointerenter",()=>{hoverPin=id;showTrace();});
 element.addEventListener("pointerleave",()=>{hoverPin=null;showTrace();});
 element.addEventListener("focus",()=>{hoverPin=id;showTrace();});
 element.addEventListener("blur",()=>{hoverPin=null;showTrace();});
 const lock=()=>{
   tracedPin=tracedPin&&currentGraph.root(tracedPin)===currentGraph.root(id)?null:id;
   showTrace();
 };
 if(keyboard)keyboardAction(element,lock);
 else element.addEventListener("click",lock);
}
function showTrace(){
 const id=tracedPin??hoverPin,root=id?currentGraph.root(id):null;
 traceLayer.replaceChildren();
 for(const node of $svg.querySelectorAll("[data-net]")){
   node.classList.toggle("trace-on",root!==null&&node.dataset.net===root);
   node.classList.toggle("trace-dim",root!==null&&node.dataset.net!==root);
   if(!node.classList.contains("trace-on"))continue;
   for(const wire of node.querySelectorAll(".wire-signal")){
     const copy=wire.cloneNode();
     copy.setAttribute("opacity","1");
     copy.setAttribute("stroke-width","2.7");
     traceLayer.append(copy);
   }
 }
 const status=$("traceStatus");
 status.hidden=!id;
 if(!id)return;
 const wires=circuit.wires.filter(w=>currentGraph.root(w.from)===root);
 const names=[...new Set(wires.map(w=>w.label).filter(Boolean))];
 const series=[...$svg.querySelectorAll("[data-series].trace-on")];
 const pins=[...new Set([id,...wires.flatMap(w=>[w.from,w.to])])];
 let route=pins.join(", ");
 if(series.length===1){
   const node=series[0],w=circuit.wires[Number(node.dataset.wire)];
   route=w.from+" → "+node.dataset.series+" → "+w.to;
 }
 status.textContent=(names.length?names.join(" / ")+" · ":"")+stateName(simulation.values[id])+" · "+route+(tracedPin?" · Esc clears":"");
}
function stateName(value){return value===1?"HIGH":value===0?"LOW":value===-1?"CONFLICT":"Floating";}
function hostPin(parent,id,p,pinLabel){
 const g=add(parent,"g",{"data-net":currentGraph.root(id)});
 const value=simulation.values[id], active=selected===id;
 const color=active?"#ffe18c":value===-1?"#ff525d":value===1?"#9ceab2":"#77808a";
 circle(g,p.x,p.y,active?3.7:2.65,"#151719",color).setAttribute("class","terminal");
 add(g,"title",{},id+" · "+pinLabel+" · "+stateName(value));
 if(mode!=="move"){
   const hit=add(g,"circle",{cx:p.x,cy:p.y,r:5,fill:"transparent","data-ui":"","aria-label":id+" "+pinLabel,"data-pin":id,class:"trace-hit"});
   if(mode==="wire")keyboardAction(hit,()=>pickPin(id));
   else attachTrace(hit,id);
 }
}
function drawChip(g,c,pins){
 const x=boardX[c.board],y=rowY(c.row),n=pinNames(c).length,half=n/2;
 const partDef=library[c.type],name=c.name??partDef?.name??c.id,subtitle=c.title??partDef?.subtitle??"custom DIP";
 const top=y-5,h=(half-1)*9.8+10;
 add(g,"path",{d:"M "+(x+122)+" "+top+" H "+(x+188)+" a 7 6 0 0 0 14 0 H "+(x+268)+" V "+(top+h)+" H "+(x+122)+" Z",fill:"#111214",stroke:"#53565d","stroke-width":1.1});
 circle(g,x+130,y+2,1.9,"#d8d9dc");
 label(g,x+195,top+h*.49,name,{"text-anchor":"middle",fill:"#f2f2f4","font-weight":750,"font-size":name.length>14?10:12});
 label(g,x+195,top+h*.49+12,subtitle,{"text-anchor":"middle",fill:"#a4a9b1","font-size":8.3});
 const names=c.pins??partDef.pins;
 for(const p of pinNames(c)){
   const id=pinId(c.id,p),point=pins.get(id),left=p<=half;
   line(g,point.x,point.y,x+(left?123:267),point.y,"#93979d",1.5);
   const pname=c.aliases?.[p]??names[p-1];
   const pinTextY=point.y-1.5;
   label(g,x+(left?111:279),pinTextY,left?pname+"  "+p:p+"  "+pname,{"text-anchor":left?"end":"start",fill:"#d9dbe0","font-size":7.8,stroke:"#1e2023","stroke-width":2.6,"stroke-linejoin":"round","paint-order":"stroke"});
   hostPin(g,id,point,pname);
 }
}
function drawSwitches(g,c,pins){
 const x=boardX[c.board],y=rowY(c.row),names=switchPins(c);
 const power=pins.get(pinId(c.id,"VCC")),ground=pins.get(pinId(c.id,"GND"));
 const last=pins.get(pinId(c.id,names.at(-1)));
 const red=palette.red,blue=palette.blue;
 rect(g,x+51,y-5,288,111,"#16181b",5,"#454951");
 label(g,x+195,y+9,c.title??c.id,{"text-anchor":"middle",fill:"#edf0ee","font-size":10,"font-weight":700});
 line(g,power.x,power.y,last.x,power.y,red,1.35);
 line(g,x+65,ground.y,ground.x,ground.y,blue,1.35);
 label(g,x+55,power.y-3,"+5V",{fill:red,"font-size":7});
 label(g,x+336,ground.y-3,"GND",{fill:blue,"font-size":7,"text-anchor":"end"});
 for(const [i,p] of names.entries()){
   const id=pinId(c.id,p),point=pins.get(id),px=point.x,on=switchValues[id];
   const button=add(g,"g",{"aria-label":(p==="Q"?c.id:p)+" "+(on?"on":"off"),"aria-pressed":!!on});
   const contact=on?"#9ef1b3":"#bac1c9";
   const active=simulation.values[id]===1;
   label(button,px,y+23,p==="Q"?c.id:p,{"text-anchor":"middle",fill:active?"#afeac0":"#c3c7cf","font-size":8,"font-weight":700});
   rect(button,px-10,y+36,20,32,on?"#22352b":"#202226",3,"#4a5158");
   line(button,px,power.y,px,y+43,red,1.1);
   circle(button,px,power.y,1.65,red);
   // Break the blue bus underneath each signal conductor to show that they do not join.
   line(button,px,y+60,px,point.y,"#16181b",4.2);
   line(button,px,y+60,px,point.y,active?"#9ef1b3":"#a5adb7",1.2);
   circle(button,px,y+43,2.05,"#16181b",red);
   circle(button,px,y+60,2.05,"#16181b",contact);
   line(button,px,y+58,on?px:px+6,on?y+45:y+46,contact,1.5);
   label(button,px-4,y+46,String(i+1),{"text-anchor":"end",fill:"#aaaeb6","font-size":6});
   label(button,px-4,y+62,String(names.length*2-i),{"text-anchor":"end",fill:"#aaaeb6","font-size":6});
   if(mode==="run"){
     rect(button,px-14,y+13,28,57,"transparent").style.cursor="pointer";
     keyboardAction(button,()=>toggle(id));
   }
   const resistor=add(g,"g",{"aria-label":p+" pull-down to ground"});
   add(resistor,"title",{},p+" · 10 kΩ pull-down from signal terminal to GND");
   add(resistor,"path",{
     d:"M "+px+" "+(y+73)+" h 8 v 2 l -2 1.5 4 1.5 -4 1.5 4 1.5 -2 1.5 V "+ground.y,
     fill:"none",stroke:blue,"stroke-width":1.05
   });
   circle(g,px,y+73,1.55,active?"#9ef1b3":"#a5adb7");
   circle(g,px+8,ground.y,1.55,blue);
   if(i===0)label(resistor,px+13,y+87,"10k",{fill:blue,"font-size":6});
   hostPin(g,id,point,"signal terminal "+(names.length*2-i));
 }
 hostPin(g,pinId(c.id,"VCC"),power,"+5 V switch supply");
 hostPin(g,pinId(c.id,"GND"),ground,"pull-down ground");
}
const segmentShapes={
 a:"6,0 31,0 35,4 31,7 6,7 2,4",b:"33,8 37,4 37,25 33,29 30,25 30,12",c:"33,32 37,36 37,57 33,61 30,57 30,36",
 d:"6,58 31,58 35,62 31,65 6,65 2,62",e:"4,32 7,36 7,57 4,61 0,57 0,36",f:"4,4 7,8 7,25 4,29 0,25 0,8",g:"6,29 31,29 35,32 31,36 6,36 2,32"
};
function drawOutput(g,c,pins){
 const voltage=p=>simulation.values[pinId(c.id,p)];
 const grounded=voltage("GND")===0;
 const y=rowY(c.row);
 if(c.kind==="display"){
   const x=boardX[c.board];
   rect(g,x+129,y+1,132,85,"#141715",7,"#414945");
   const segments=add(g,"g",{transform:"translate("+(x+182)+" "+(y+12)+") scale(.82)"});
   for(const [s,points] of Object.entries(segmentShapes))add(segments,"polygon",{points,fill:grounded&&voltage(s)===1?"#91ffad":"#293b30"});
   label(g,x+195,y+78,c.title??c.id,{"text-anchor":"middle",fill:"#c4d0c8","font-size":8.5});
   if(circuit.wires.some(w=>segmentResistor(...layoutWireEnds(pins,w))?.segment.c===c)){
     label(g,x+137,y+26,segmentResistance+" Ω",{fill:"#b7c6bc","font-size":7});
     label(g,x+137,y+35,"per seg.",{fill:"#b7c6bc","font-size":7});
   }
   for(const p of pinNames(c)){
     const id=pinId(c.id,p),point=pins.get(id);
     if(p!=="GND")label(g,point.x,point.y+10,p,{"text-anchor":"middle","font-size":7});
     hostPin(g,id,point,p);
   }
 }else{
   const point=pins.get(pinId(c.id,"IN")),x=point.x+29,on=grounded&&voltage("IN")===1, color=palette[c.color??"green"];
   rect(g,x-28,y-7,56,24,"#16181b",5,"#45494f");
   if(on)circle(g,x,y,8,color).setAttribute("opacity",".19");
   circle(g,x,y,4.5,on?color:"#3b3d41",color);
   label(g,x,y+12,c.title??c.id,{"text-anchor":"middle",fill:"#c7ccd1","font-size":7.7});
   for(const p of pinNames(c))hostPin(g,pinId(c.id,p),pins.get(pinId(c.id,p)),p);
 }
}
function draw(){
 hoverPin=null;
 currentGraph=graph(circuit);
 $svg.replaceChildren();
 add($svg,"title",{},circuit.title);
 const group=add($svg,"g",{"font-family":"ui-monospace, Consolas, monospace"});
 rect(group,0,0,960,716,"#141414");
 drawBoard(group,"L");drawBoard(group,"R");
 const pins=anchorMap();
 drawWires(group,pins);
 for(const c of circuit.components){
   const g=add(group,"g",{"data-component":c.id});
   if(c.kind==="chip")drawChip(g,c,pins);
   else if(switchPins(c).length)drawSwitches(g,c,pins);
   else drawOutput(g,c,pins);
   if(mode==="move"){
     const y=rowY(c.row),x=boardX[c.board];
     const hit=rect(g,x+45,y-6,300,11+componentRows(c)*9.8,moveSelection===c?"#9ff6b526":"transparent",5);
     hit.setAttribute("data-ui","");
     hit.setAttribute("aria-label","Move "+c.id);
     hit.style.cssText="cursor:grab;touch-action:none";
     hit.setAttribute("tabindex","0");
     hit.setAttribute("role","button");
     hit.addEventListener("pointerdown",event=>{
       drag={c,at:svgPoint(event),origin:{board:c.board,row:c.row}};
       $svg.setPointerCapture(event.pointerId);
     });
     hit.addEventListener("keydown",event=>{
       const offsets={ArrowUp:-1,ArrowDown:1,ArrowLeft:0,ArrowRight:0};
       if(!Object.hasOwn(offsets,event.key))return;
       event.preventDefault();
       moveSelection=c;
       moveComponent(c,event.key==="ArrowLeft"?"L":event.key==="ArrowRight"?"R":c.board,c.row+offsets[event.key]);
       [...$svg.querySelectorAll("[data-component]")].find(node=>node.dataset.component===c.id)?.querySelector("[data-ui]")?.focus();
     });
   }
 }
 if(mode==="wire"){
   for(const id of railIds){
     const p=railAnchor(id);
     if(selected===id)line(group,p.x,60,p.x,rowsBottom,"#ffe18c",2);
     const hit=add(group,"line",{x1:p.x,y1:60,x2:p.x,y2:rowsBottom,stroke:"transparent","stroke-width":8,"data-ui":"","aria-label":id,"data-pin":id,style:"cursor:crosshair"});
     keyboardAction(hit,()=>pickPin(id));
   }
 }
 showTrace();
}
function svgPoint(event){
 return new DOMPoint(event.clientX,event.clientY).matrixTransform($svg.getScreenCTM().inverse());
}
function moveComponent(c,board,row){
 const existing=c.board;
 c.board=board;
 c.row=Math.min(64-componentRows(c),Math.max(1,row));
 if(existing!==board){
   for(const w of circuit.wires){
     if(w.tick&&w.to.startsWith(c.id+".")&&railIds.includes(w.from))w.from=board+w.from.slice(1);
   }
 }
 refresh();
}
$svg.addEventListener("pointermove",event=>{
 if(!drag)return;
 const p=svgPoint(event);
 const board=Math.abs(p.x-drag.at.x)>85?(p.x<480?"L":"R"):drag.origin.board;
 const row=drag.origin.row+Math.round((p.y-drag.at.y)/9.8);
 moveSelection=drag.c;
 if(board!==drag.c.board||row!==drag.c.row)moveComponent(drag.c,board,row);
});
for(const event of ["pointerup","pointercancel","lostpointercapture"])$svg.addEventListener(event,()=>{drag=null;});
function pickPin(id){
 if(!selected){selected=id;refresh();focusPin(id);return;}
 if(selected===id){selected=null;refresh();focusPin(id);return;}
 const first=selected;
 const found=circuit.wires.findIndex(w=>(w.from===first&&w.to===id)||(w.from===id&&w.to===first));
 if(found>=0)circuit.wires.splice(found,1);
 else connect(circuit,first,id,$("color").value);
 selected=null;
 refresh();
 focusPin(id);
}
function focusPin(id){
 [...$svg.querySelectorAll("[data-pin]")].find(node=>node.dataset.pin===id)?.focus();
}
function maybeBuzz(){
 if(!sound)return;
 const active=circuit.components.some(c=>c.kind==="buzzer"&&simulation.values[c.id+".IN"]===1&&simulation.values[c.id+".GND"]===0);
 if(active&&!sound.active){
   const osc=sound.context.createOscillator(), volume=sound.context.createGain(), t=sound.context.currentTime;
   osc.frequency.value=530;
   volume.gain.setValueAtTime(.055,t);
   volume.gain.exponentialRampToValueAtTime(.001,t+.23);
   osc.connect(volume).connect(sound.context.destination);
   osc.start(t);osc.stop(t+.24);
 }
 sound.active=active;
}
function activateAudio(){
 if(!circuit.components.some(c=>c.kind==="buzzer")||!window.AudioContext)return;
 try{
   sound??={context:new AudioContext(),active:false};
   sound.context.resume().catch(()=>{});
 }catch{}
}
function toggle(id){
 activateAudio();
 switchValues[id]^=1;
 refresh();
 const labelText=id.split(".")[1];
 [...$svg.querySelectorAll("[aria-pressed]")].find(node=>node.getAttribute("aria-label").startsWith((labelText==="Q"?id.split(".")[0]:labelText)+" "))?.focus();
}
function displayDigit(c){
 const value=simulation.values;
 if(!c||value[c.id+".GND"]!==0)return "Blank";
 const active=[..."abcdefg"].filter(s=>value[c.id+"."+s]===1).join("");
 const digit=digits.indexOf(active);
 return digit>=0?String(digit):active?"Pattern":"Blank";
}
function showMetrics(){
 const val=id=>simulation.values[id];
 const readout=ids=>ids.map(id=>val(id)===undefined?"·":val(id)===-1?"!":val(id)).join("");
 const readDecimal=ids=>{
   const states=ids.map(val);
   return states.every(v=>v===0||v===1)?states.reduce((n,v,i)=>n|(v<<i),0):"—";
 };
 let items=[],note="";
 const switchWord=prefix=>bits.slice().reverse().map(i=>"SW."+prefix+i);
 if(circuit.key==="adder"){
   items=[["A[3:0]",readout(switchWord("A"))],["B[3:0]",readout(switchWord("B"))],["S[3:0]",readout([...addS].reverse().map(p=>"ADD."+p))],["Cout",readout(["ADD.9"])],["Operation",val("SW.sub")?"A − B":"A + B"],["Display",displayDigit(circuit.components.find(c=>c.id==="SEG"))]];
   note=val("SW.sub")?"In subtraction, Cout = 1 means no borrow. The CD4511B blanks BCD inputs above 9.":"The CD4511B blanks BCD inputs above 9.";
 }else if(circuit.key==="alu"){
   const op=readDecimal(["SW.op0","SW.op1"]);
   items=[["A",readDecimal(["SW.A0","SW.A1"])],["B",readDecimal(["SW.B0","SW.B1"])],["Operation",["ADD","AND","OR","XOR"][op]??"—"],["Display",displayDigit(circuit.components.find(c=>c.id==="SEG"))]];
   note="op1:op0 selects ADD (00), AND (01), OR (10), or XOR (11).";
 }else if(circuit.key==="hlsm"){
   items=[["Reg A",readDecimal(regQ.slice(0,4).map(p=>"REG_A."+p))],["Reg B",readDecimal(regQ.slice(0,4).map(p=>"REG_B."+p))],["Data",readDecimal([...switchWord("D")].reverse())],["Clock",readout(["SW.clk"])]];
   note="Set D and enable loadA or loadB, then pulse the clock. zero selects 0000. The comparator drives green for equality, red for A < B, and the buzzer for A > B.";
 }else{
   for(const c of circuit.components){
     if(c.kind==="display")items.push([c.title??c.id,displayDigit(c)]);
     if(["led","buzzer"].includes(c.kind))items.push([c.title??c.id,val(c.id+".GND")===0&&val(c.id+".IN")===1?"ON":"OFF"]);
   }
   if(!items.length)items=[["Components",circuit.components.length],["Jumpers",circuit.wires.length]];
   note="Unconnected logic inputs read LOW in this model.";
 }
 if(Object.values(simulation.values).includes(-1))note+=" Conflicting drivers are shown in red.";
 if(simulation.unsettled)note+=" Circuit did not settle.";
 const metrics=$("metrics");
 metrics.replaceChildren();
 for(const [name,value] of items){
   const cell=document.createElement("div");
   cell.className="metric";
   const text=document.createElement("small"),data=document.createElement("b");
   text.textContent=name;data.textContent=value;cell.append(text,data);metrics.append(cell);
 }
 $("simNote").textContent=note;
 $("clock").hidden=!circuit.components.some(c=>c.kind==="switches"&&c.names.includes("clk"));
}
function refresh(){
 simulation=simulate(circuit,switchValues,memory);
 draw();
 showMetrics();
 maybeBuzz();
 $("modeStatus").textContent=mode==="wire"
   ?selected?"Selected "+selected+". Choose a second pin.":"Pick two pins or rails to add or remove a jumper. Click an existing wire to remove it."
   :mode==="move"?"Drag a component to a row or board. Arrow keys move a focused component."
   :"Click a switch to toggle it. Hover a pin or wire to trace the net, or click to keep it highlighted.";
}
function load(d){
 circuit=d;
 routed={key:"",paths:[]};
 tracedPin=null; hoverPin=null;
 $("diagramTitle").textContent=d.title;
 $("preset").value=Object.hasOwn(presets,d.key)?d.key:"custom";
 memory=Object.create(null);switchValues={};
 for(const c of circuit.components){
   memory[c.id]={};
   for(const p of switchPins(c))switchValues[pinId(c.id,p)]=+(c.initial?.[p]===1);
 }
 selected=null;moveSelection=null;mode="run";
 $("wireMode").setAttribute("aria-pressed","false");
 $("moveMode").setAttribute("aria-pressed","false");
 refresh();
}
function setMode(requested){
 mode=mode===requested?"run":requested;
 tracedPin=null;hoverPin=null;selected=null;moveSelection=null;
 $("wireMode").setAttribute("aria-pressed",mode==="wire");
 $("moveMode").setAttribute("aria-pressed",mode==="move");
 refresh();
}
function status(message,error=false){
 $("editorStatus").textContent=message;
 $("editorStatus").classList.toggle("error",error);
}
$("wireMode").onclick=()=>setMode("wire");
$("moveMode").onclick=()=>setMode("move");
let lastPreset="adder";
function loadPreset(key){
 lastPreset=key;
 load(validate(presets[key]()));
 status("");
}
$("preset").onchange=()=>loadPreset($("preset").value);
$("reset").onclick=()=>loadPreset(lastPreset);
$("example").onclick=()=>{$("spec").value=example;$("spec").focus();status("");};
$("build").onclick=()=>{
 try{const d=parseAssignment($("spec").value);load(d);status("Built "+d.title+".");}
 catch(error){status(error.message,true);}
};
$("clock").onclick=()=>{
 activateAudio();
 const c=circuit.components.find(c=>c.kind==="switches"&&c.names.includes("clk"));
 const id=pinId(c.id,"clk");
 for(const value of [0,1,0]){switchValues[id]=value;refresh();}
};
function download(blob,extension){
 const url=URL.createObjectURL(blob),link=document.createElement("a");
 link.href=url;
 link.download=(String(circuit.title).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"logic-bench")+"."+extension;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function exportedSvg(){
 const copy=$svg.cloneNode(true);
 copy.querySelectorAll("[data-ui]").forEach(node=>node.remove());
 copy.removeAttribute("id");
 copy.setAttribute("width","960");
 copy.setAttribute("height","716");
 return new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml;charset=utf-8"});
}
function save(type){
 if(type==="json"){
   const data={...circuit,components:circuit.components.map(({compiled,...c})=>({
     ...c,...(switchPins(c).length?{initial:Object.fromEntries(switchPins(c).map(p=>[p,switchValues[pinId(c.id,p)]]))}:{})
   }))};
   download(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),"json");
 }else if(type==="svg")download(exportedSvg(),"svg");
 else{
   const url=URL.createObjectURL(exportedSvg()), image=new Image();
   image.onload=()=>{
     const canvas=document.createElement("canvas");
     canvas.width=2880;canvas.height=2148;
     canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
     URL.revokeObjectURL(url);
     canvas.toBlob(blob=>blob?download(blob,"png"):status("Could not encode PNG.",true),"image/png");
   };
   image.onerror=()=>{URL.revokeObjectURL(url);status("Could not render PNG.",true);};
   image.src=url;
 }
}
document.querySelectorAll("[data-export]").forEach(button=>button.onclick=()=>save(button.dataset.export));
document.addEventListener("keydown",event=>{
 if(event.key!=="Escape")return;
 if(mode!=="run"){setMode(mode);$("wireMode").focus();}
 else{tracedPin=null;hoverPin=null;showTrace();}
});
const partCards=Object.values(library).map(part=>{
 const card=document.createElement("details");
 card.className="part-card";
 for(const [tag,text] of [["summary",part.name],["p",part.subtitle]]){
   const node=document.createElement(tag);
   node.textContent=text;
   card.append(node);
 }
 const table=document.createElement("table");
 table.className="pin-table";
 const heading=table.createTHead().insertRow();
 for(const label of ["Pin","Signal"]){
   const cell=document.createElement("th");
   cell.scope="col";cell.textContent=label;heading.append(cell);
 }
 const body=table.createTBody();
 part.pins.forEach((signal,index)=>{
   const row=body.insertRow();
   row.insertCell().textContent=String(index+1);
   row.insertCell().textContent=signal;
 });
 card.append(table);
 $("partsList").append(card);
 return card;
});
for(const [name,description] of [
 ["470 Ω series resistor","Use one between each CD4511B output and its matching display segment."],
 ["10 kΩ pull-down resistor","Connect the switch signal terminal to GND through this resistor."],
 ["Common-cathode display","Connect the common pin or pins to GND. Check the display part number for its physical pinout."]
]){
 const card=document.createElement("article");
 card.className="part-card";
 const title=document.createElement("h3"),text=document.createElement("p");
 title.textContent=name;text.textContent=description;
 card.append(title,text);$("partsList").append(card);partCards.push(card);
}
$("partSearch").addEventListener("input",event=>{
 const query=event.target.value.trim().toLowerCase();
 for(const card of partCards)card.hidden=!card.textContent.toLowerCase().includes(query);
 $("noParts").hidden=partCards.some(card=>!card.hidden);
});
let diagramZoom=100;
function zoomDiagram(value){
 diagramZoom=Math.max(75,Math.min(200,value));
 $("diagram").style.setProperty("--zoom",diagramZoom/100);
 $("zoomReset").textContent=diagramZoom+"%";
 $("zoomOut").disabled=diagramZoom===75;
 $("zoomIn").disabled=diagramZoom===200;
}
$("zoomOut").onclick=()=>zoomDiagram(diagramZoom-25);
$("zoomReset").onclick=()=>zoomDiagram(100);
$("zoomIn").onclick=()=>zoomDiagram(diagramZoom+25);
$("importFile").onclick=()=>$("jsonFile").click();
$("jsonFile").addEventListener("change",async event=>{
 const file=event.target.files[0];
 if(!file)return;
 try{
   $("spec").value=await file.text();
   $("build").click();
 }catch{status("Could not read that file.",true);}
 finally{event.target.value="";}
});
loadPreset("adder");
