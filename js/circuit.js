const palette = {cyan:"#51c8df",violet:"#b7a0ff",amber:"#ffc476",green:"#80eda8",rose:"#f799bc",blue:"#73aaff",red:"#ff777e"};
const bits = [0,1,2,3];
const digits = ["abcdef","bc","abdeg","abcdg","bcfg","acdfg","acdefg","abc","abcdefg","abcdfg"];
const addA = [5,3,14,12], addB = [6,2,15,11], addS = [4,1,13,10];
const muxI0 = [2,5,11,14], muxI1 = [3,6,10,13], muxY = [4,7,9,12];
const decIn = [7,1,2,6], decOut = [13,12,11,10,9,15,14];
const segmentResistance=470;
const regD = [3,4,7,8,13,14,17,18], regQ = [2,5,6,9,12,15,16,19];
const cmpA = [10,12,13,15], cmpB = [9,11,14,1];
const gateA = [1,4,9,12], gateB = [2,5,10,13], gateY = [3,6,8,11];
const invA = [1,3,5,9,11,13], invY = [2,4,6,8,10,12];
const mux153I = [[6,5,4,3],[10,11,12,13]];
const map = (pins, names) => Object.fromEntries(pins.map((pin,i) => [pin,names[i]]));
const labels = (pins,prefix) => map(pins,pins.map((_,i) => prefix+i));
const part = (name, subtitle, pinList, out, run) => ({name,subtitle,pins:pinList.split(" "),out,run});
const read = (pinList, get) => pinList.reduce((n,p,i) => n | (get(p) << i),0);
const write = (pins,n) => map(pins,pins.map((_,i) => (n >> i)&1));
const library = {
 HC04:part("SN74HC04","hex inverter","1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC",invY,g=>map(invY,invA.map(p=>+!g(p)))),
 HC157:part("SN74HC157","quad 2-to-1 mux","SEL 1I0 1I1 1Y 2I0 2I1 2Y GND 3Y 3I1 3I0 4Y 4I1 4I0 /E VCC",muxY,g=>map(muxY,bits.map(i=>g(15)?0:g((g(1)?muxI1:muxI0)[i])))),
 HC283:part("CD74HC283","4-bit adder","Σ2 B2 A2 Σ1 A1 B1 Cin GND Cout Σ4 B4 A4 Σ3 A3 B3 VCC",[...addS,9],g=>write([...addS,9],read(addA,g)+read(addB,g)+g(7))),
 CD4511B:part("CD4511B","BCD-to-7-seg","B C /LT /BL LE D A GND e d c b a g f VCC",decOut,(g,m)=>{
   const code = g(5)?(m.latch??0):read(decIn,g);
   const lit = !g(3)?"abcdefg":!g(4)?"":digits[code]??"";
   return map(decOut,Array.from("abcdefg",s=>+lit.includes(s)));
 }),
 HC153:part("SN74HC153N","dual 4-to-1 mux","/1E S1 1I3 1I2 1I1 1I0 1Y GND 2Y 2I0 2I1 2I2 2I3 S0 /2E VCC",[7,9],g=>{
   const select = read([14,2],g);
   return {7:g(1)?0:g(mux153I[0][select]),9:g(15)?0:g(mux153I[1][select])};
 }),
 HC377:part("SN74HC377","octal D register","/E Q0 D0 D1 Q1 Q2 D2 D3 Q3 GND CLK Q4 D4 D5 Q5 Q6 D6 D7 Q7 VCC",regQ,(g,m)=>write(regQ,m.value??0)),
 HCT85:part("CD74HCT85","4-bit comparator","B3 I< I= I> Q> Q= Q< GND B0 A0 B1 A1 A2 B2 A3 VCC",[5,6,7],g=>{
   const a=read(cmpA,g),b=read(cmpB,g);
   if(a!==b)return {5:+(a>b),6:0,7:+(a<b)};
   return {5:+(!g(3)&&!g(2)),6:g(3),7:+(!g(3)&&!g(4))};
 }),
 ATF22V10:part("ATF22V10","programmable controller","CLK IN2 IN3 IN4 IN5 IN6 IN7 IN8 IN9 IN10 IN11 GND IN13 IO14 IO15 IO16 IO17 IO18 IO19 IO20 IO21 IO22 IO23 VCC",[],()=>({}))
};
for(const [key,title,op] of [["HC08","quad AND",(a,b)=>a&b],["HC32","quad OR",(a,b)=>a|b],["HC86","quad XOR",(a,b)=>a^b]]){
 library[key]=part("74"+key,title,"1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC",gateY,g=>map(gateY,gateA.map((p,i)=>op(g(p),g(gateB[i])))));
}
const getPart = name => Object.entries(library).find(([key,definition])=>[key,"74"+key,definition.name].some(alias=>alias.toUpperCase()===name.toUpperCase()))?.[0];
const rowY = row => 61+(row-1)*9.8;
const boardX = {L:30,R:540};
const rowsBottom = rowY(63);
const railIds = [];
for(const board of ["L","R"]) for(const side of ["L","R"]) for(const voltage of ["VCC","GND"]) railIds.push([board,side,voltage].join("."));
const pinId = (id,pin) => id+"."+pin;
const rail = (board,voltage,side="L") => [board,side,voltage].join(".");
const design = (title,key="custom") => ({title,key,components:[],wires:[]});
function connect(d,from,to,color="cyan",label="",tick=false){
 d.wires.push({from,to,color,label,tick});
}
function chip(d,id,type,board,row,aliases={},extra={}){
 const component={id,kind:"chip",type,board,row,aliases,...extra};
 d.components.push(component);
 const pins=library[type].pins;
 for(const voltage of ["VCC","GND"]){
   const pin=pins.indexOf(voltage)+1;
   if(pin)connect(d,rail(board,voltage,pin<=pins.length/2?"L":"R"),pinId(id,pin),voltage==="VCC"?"red":"blue",voltage,true);
 }
 return component;
}
function switches(d,names,board,row,initial={},title="Switches"){
 d.components.push({id:"SW",kind:"switches",names,board,row,initial,title});
 connect(d,rail(board,"VCC"),"SW.VCC","red","+5 V",true);
 connect(d,rail(board,"GND","R"),"SW.GND","blue","GND",true);
}
function output(d,id,kind,board,row,color="green",title=id){
 d.components.push({id,kind,board,row,color,title});
 connect(d,rail(board,"GND","R"),pinId(id,"GND"),"blue","GND",true);
}
function tie(d,board,id,pin,high=false){
 const partDef=library[d.components.find(c=>c.id===id).type];
 const voltage=high?"VCC":"GND";
 connect(d,rail(board,voltage,pin<=partDef.pins.length/2?"L":"R"),pinId(id,pin),high?"red":"blue",voltage,true);
}
function decoder(d,row,displayRow){
 chip(d,"DEC","CD4511B","R",row);
 for(const pin of [3,4])tie(d,"R","DEC",pin,true);
 tie(d,"R","DEC",5);
 output(d,"SEG","display","R",displayRow,"green","7-seg · common cathode");
 decOut.forEach((pin,i)=>connect(d,"DEC."+pin,"SEG."+"abcdefg"[i],"green","abcdefg"[i]));
}
function adder(){
 const d=design("4-Bit Adder/Subtractor","adder");
 switches(d,["A3","A2","A1","A0","B3","B2","B1","B0","sub"],"L",7,{A2:1,A0:1,B1:1},"Switches: A[3:0], B[3:0], sub");
 chip(d,"INV","HC04","L",26,{...labels(invA.slice(0,4),"B"),...labels(invY.slice(0,4),"~B")});
 chip(d,"MUX","HC157","L",46,{1:"SEL · sub",...labels(muxI0,"I0 · B"),...labels(muxI1,"I1 · ~B"),...labels(muxY,"Y")});
 chip(d,"ADD","HC283","R",9,{...labels(addA,"A"),...labels(addB,"Y"),...labels(addS,"S"),7:"Cin · sub"});
 decoder(d,31,51);
 output(d,"COUT","led","R",55,"amber","Cout");
 bits.forEach(i=>{
   const b="B"+i;
   connect(d,"SW."+b,"INV."+invA[i],"violet",b);
   connect(d,"SW."+b,"MUX."+muxI0[i],"violet",b);
   connect(d,"INV."+invY[i],"MUX."+muxI1[i],"rose","~"+b);
   connect(d,"SW.A"+i,"ADD."+addA[i],"cyan","A"+i);
   connect(d,"MUX."+muxY[i],"ADD."+addB[i],"amber","Y"+i);
   connect(d,"ADD."+addS[i],"DEC."+decIn[i],"green","S"+i);
 });
 for(const pin of invA.slice(4))tie(d,"L","INV",pin);
 tie(d,"L","MUX",15);
 connect(d,"SW.sub","MUX.1","amber","sub");
 connect(d,"SW.sub","ADD.7","amber","Cin");
 connect(d,"ADD.9","COUT.IN","amber","Cout");
 return d;
}
function alu(){
 const d=design("2-Bit ALU","alu");
 switches(d,["A1","A0","B1","B0","op1","op0"],"L",5,{A1:1,B0:1},"Switches: A, B, op");
 chip(d,"AND","HC08","L",19);
 chip(d,"OR","HC32","L",31);
 chip(d,"XOR","HC86","L",43);
 chip(d,"INV","HC04","L",55);
 chip(d,"ADD","HC283","R",7);
 chip(d,"MUX","HC153","R",21);
 decoder(d,36,53);
 for(let i=0;i<4;i++){
   if(i<2){
     connect(d,"SW.A"+i,"ADD."+addA[i],"cyan","A"+i);
     connect(d,"SW.B"+i,"ADD."+addB[i],"violet","B"+i);
     for(const id of ["AND","OR","XOR"]){
       connect(d,"SW.A"+i,id+"."+gateA[i],"cyan","A"+i);
       connect(d,"SW.B"+i,id+"."+gateB[i],"violet","B"+i);
     }
     [pinId("ADD",addS[i]),pinId("AND",gateY[i]),pinId("OR",gateY[i]),pinId("XOR",gateY[i])].forEach((source,j)=>connect(d,source,"MUX."+mux153I[i][j],["amber","green","rose","violet"][j]));
   } else {
     for(const id of ["AND","OR","XOR"])for(const p of [gateA[i],gateB[i]])tie(d,"L",id,p);
     for(const p of [addA[i],addB[i]])tie(d,"R","ADD",p);
   }
 }
 for(const p of invA.slice(1))tie(d,"L","INV",p);
 for(const p of [1,15])tie(d,"R","MUX",p);
 tie(d,"R","ADD",7);
 tie(d,"R","DEC",decIn[3]);
 connect(d,"SW.op0","MUX.14","amber","op0");
 connect(d,"SW.op1","MUX.2","amber","op1");
 connect(d,"MUX.7","DEC."+decIn[0],"green","Q0");
 connect(d,"MUX.9","DEC."+decIn[1],"green","Q1");
 connect(d,"SW.op0","OR.9","amber");
 connect(d,"SW.op1","OR.10","amber");
 // Replace the unused channel ties because it decodes the ADD operation.
 d.wires=d.wires.filter(w=>!(w.tick && ["OR.9","OR.10","AND.9","AND.10"].includes(w.to)));
 connect(d,"OR.8","INV.1","rose","any op");
 connect(d,"INV.2","AND.9","rose","ADD selected");
 connect(d,"ADD.13","AND.10","amber","sum bit 2");
 connect(d,"AND.8","DEC."+decIn[2],"green","Q2");
 return d;
}
function hlsm(){
 const d=design("HLSM Controller + Datapath","hlsm");
 switches(d,["D3","D2","D1","D0","loadA","loadB","zero","clk"],"L",5,{D1:1,loadA:1},"Switches: data and control");
 chip(d,"CTRL","ATF22V10","L",25,{2:"loadA",3:"loadB",4:"zero",5:"A=B",6:"A<B",7:"A>B",23:"/EA",22:"/EB",21:"SEL",20:"red",19:"green",18:"buzz"},{rules:{23:"!2",22:"!3",21:"4",20:"6",19:"5",18:"7"}});
 chip(d,"MUX","HC157","L",49);
 chip(d,"REG_A","HC377","R",8,{}, {title:"A register"});
 chip(d,"REG_B","HC377","R",24,{}, {title:"B register"});
 chip(d,"CMP","HCT85","R",40);
 for(const [id,kind,row,color,title] of [["RED","led",53,"red","A < B"],["BUZZ","buzzer",57,"amber","A > B"],["GREEN","led",61,"green","A = B"]])output(d,id,kind,"R",row,color,title);
 for(const [name,p] of [["clk",1],["loadA",2],["loadB",3],["zero",4]])connect(d,"SW."+name,"CTRL."+p,"cyan",name);
 for(const [p,o] of [[5,6],[6,7],[7,5]])connect(d,"CMP."+o,"CTRL."+p,"violet");
 for(const [p,id] of [[20,"RED"],[19,"GREEN"],[18,"BUZZ"]])connect(d,"CTRL."+p,id+".IN","rose");
 for(const [id,p] of [["REG_A",23],["REG_B",22]]){
   connect(d,"CTRL."+p,id+".1","amber","enable");
   connect(d,"SW.clk",id+".11","cyan","clock");
   for(const i of [4,5,6,7])tie(d,"R",id,regD[i]);
 }
 for(const p of [2,4])tie(d,"R","CMP",p);
 tie(d,"R","CMP",3,true);
 tie(d,"L","MUX",15);
 connect(d,"CTRL.21","MUX.1","amber","zero select");
 for(const i of bits){
   connect(d,"SW.D"+i,"MUX."+muxI0[i],"cyan","D"+i);
   tie(d,"L","MUX",muxI1[i]);
   for(const [id,pins] of [["REG_A",cmpA],["REG_B",cmpB]]){
     connect(d,"MUX."+muxY[i],id+"."+regD[i],"amber","data "+i);
     connect(d,id+"."+regQ[i],"CMP."+pins[i],"violet",id.slice(-1)+i);
   }
 }
 return d;
}
const presets={adder,alu,hlsm};
function pinNames(c){
 if(c.kind==="chip")return (c.pins??library[c.type].pins).map((_,i)=>i+1);
 if(c.kind==="switches")return [...c.names,"VCC","GND"];
 if(c.kind==="switch")return ["Q","VCC","GND"];
 return c.kind==="display"?[..."abcdefg","GND"]:["IN","GND"];
}
const switchPins = c => c.kind==="switches"?c.names:c.kind==="switch"?["Q"]:[];
function evaluateRule(source){
 const tokens=String(source).match(/\d+|[!&|^()]/g)??[];
 if(tokens.join("")!==String(source).replace(/\s/g,""))throw Error("Invalid logic rule "+source);
 let pos=0;
 function atom(){
   const token=tokens[pos++];
   if(token==="!") {const term=atom();return g=>+!term(g);}
   if(token==="("){const term=expr();if(tokens[pos++]!==")")throw Error("Missing ) in "+source);return term;}
   if(token==="0")return ()=>0;
   if(token && /^\d+$/.test(token))return g=>g(Number(token));
   throw Error("Expected pin number in "+source);
 }
 function chain(next,operators){
   let left=next();
   while(operators.includes(tokens[pos])){
     const op=tokens[pos++],a=left,b=next();
     left=g=>op==="&"?a(g)&b(g):op==="^"?a(g)^b(g):a(g)|b(g);
   }
   return left;
 }
 const and=()=>chain(atom,["&"]),xor=()=>chain(and,["^"]),expr=()=>chain(xor,["|"]);
 const run=expr();
 if(pos!==tokens.length)throw Error("Unexpected token in "+source);
 return run;
}
function graph(circuit,switchValues=null){
 const parents=new Map(railIds.map(id=>[id,id]));
 for(const c of circuit.components)for(const p of pinNames(c))parents.set(pinId(c.id,p),pinId(c.id,p));
 function root(id){
   let result=id;
   while(parents.get(result)!==result)result=parents.get(result);
   while(id!==result){const next=parents.get(id);parents.set(id,result);id=next;}
   return result;
 }
 for(const w of circuit.wires)parents.set(root(w.to),root(w.from));
 if(switchValues){
   for(const c of circuit.components)for(const p of switchPins(c)){
     const id=pinId(c.id,p);
     if(switchValues[id])parents.set(root(id),root(pinId(c.id,"VCC")));
   }
 }
 return {root,pins:[...parents.keys()]};
}
function simulate(circuit,switchValues,memory){
 const {root,pins}=graph(circuit,switchValues);
 const nets=new Map(),strongNets=new Set();
 const weakDrivers=new Set(Object.keys(switchValues));
 const drivers=new Map(railIds.map(id=>[id,+id.endsWith("VCC")]));
 function drive(net,value){
   nets.set(net,nets.has(net)&&nets.get(net)!==value?-1:value);
 }
 function resolve(){
   nets.clear();
   strongNets.clear();
   for(const [id,value] of drivers){
     if(weakDrivers.has(id))continue;
     const net=root(id);
     strongNets.add(net);
     drive(net,value);
   }
   for(const [id,value] of drivers){
     if(!weakDrivers.has(id))continue;
     const net=root(id);
     if(!strongNets.has(net))drive(net,value);
   }
 }
 const value=id=>nets.get(root(id));
 const input=id=>+(value(id)===1);
 const powered=c=>{
   const names=c.pins??library[c.type]?.pins;
   const supply=names?names.indexOf("VCC")+1:"VCC";
   const ground=names?names.indexOf("GND")+1:"GND";
   return (!supply||value(pinId(c.id,supply))===1)&&(!ground||value(pinId(c.id,ground))===0);
 };
 let unsettled=false;
 function settle(){
   for(let pass=0;pass<64;pass++){
     resolve();
     const next=new Map();
     for(const c of circuit.components){
       if(c.kind==="chip"){
         if(!powered(c))continue;
         const g=p=>input(pinId(c.id,p));
         const results=library[c.type]?.run(g,memory[c.id])??{};
         for(const [p,fn] of c.compiled)results[p]=fn(g);
         for(const [p,v] of Object.entries(results))next.set(pinId(c.id,p),v);
       }else if(switchPins(c).length){
         const ground=value(pinId(c.id,"GND"));
         if(ground===0||ground===1)for(const pin of switchPins(c))next.set(pinId(c.id,pin),ground);
       }
     }
     const changed=[...drivers].some(([id,v])=>!railIds.includes(id)&&next.get(id)!==v)
       || [...next].some(([id,v])=>drivers.get(id)!==v);
     if(!changed)return;
     for(const id of drivers.keys())if(!railIds.includes(id))drivers.delete(id);
     for(const [id,v] of next)drivers.set(id,v);
   }
   resolve();
   unsettled=true;
 }
 settle();
 const updates=[];
 for(const c of circuit.components){
   if(c.kind!=="chip")continue;
   const m=memory[c.id],g=p=>input(pinId(c.id,p));
   if(c.type==="HC377"){
     const clk=g(11);
     if(powered(c)&&clk&&!m.clock&&value(pinId(c.id,1))===0)updates.push(()=>{m.value=read(regD,g);});
     m.clock=clk;
   }
   if(c.type==="CD4511B"&&powered(c)&&!g(5))updates.push(()=>{m.latch=read(decIn,g);});
 }
 updates.forEach(update=>update());
 if(updates.length)settle();
 return {values:Object.fromEntries(pins.map(id=>[id,value(id)])),unsettled};
}
function validate(d){
 if(!d||!Array.isArray(d.components)||!Array.isArray(d.wires))throw Error("JSON needs components and wires arrays.");
 if(d.components.length>50||d.wires.length>500)throw Error("Use up to 50 components and 500 jumpers.");
 const ids=new Set();
 const pins=new Set(railIds);
 for(const c of d.components){
   if(!c||!/^\w[\w-]*$/.test(c.id)||ids.has(c.id))throw Error("Component IDs must be unique words.");
   ids.add(c.id);
   if(!["chip","switch","switches","led","buzzer","display"].includes(c.kind))throw Error("Unknown component kind for "+c.id);
   if(c.kind==="chip"){
     c.type=getPart(String(c.type??""))??"custom";
     if(c.pins&&(!Array.isArray(c.pins)||c.pins.length<2||c.pins.length>24||c.pins.length%2||c.pins.some(p=>typeof p!=="string")))throw Error("Use 2–24 pin names in pairs for "+c.id);
     if(c.type==="custom"&&!c.pins)throw Error("Unknown IC "+c.id+". Provide its pinout with dip or pins.");
     if(c.pins&&library[c.type]&&c.pins.length!==library[c.type].pins.length)throw Error("Pin count does not match "+c.id);
     c.compiled=Object.entries(c.rules??{}).map(([p,rule])=>{
       const count=pinNames(c).length;
       const validPin=n=>Number.isInteger(+n)&&+n>=1&&+n<=count;
       if(!validPin(p)||(String(rule).match(/\d+/g)??[]).some(n=>n!=="0"&&!validPin(n)))throw Error("Rule pin out of range on "+c.id);
       return [p,evaluateRule(rule)];
     });
   }
   const height=componentRows(c);
   if(!Object.hasOwn(boardX,c.board)||!Number.isInteger(c.row)||c.row<1||c.row+height>64)throw Error("Component "+c.id+" must fit rows 1–63 on board L or R.");
   if(c.kind==="switches"&&(!Array.isArray(c.names)||c.names.length<1||c.names.length>10||new Set(c.names).size!==c.names.length||c.names.some(n=>!/^\w+$/.test(n)||["VCC","GND"].includes(n))))throw Error("Use 1–10 unique switch names.");
   if(c.color&&!Object.hasOwn(palette,c.color))throw Error("Unknown color on "+c.id);
   for(const p of pinNames(c))pins.add(pinId(c.id,p));
 }
 for(const w of d.wires){
   if(!w||!pins.has(w.from)||!pins.has(w.to)||w.from===w.to)throw Error("Invalid jumper "+w?.from+" → "+w?.to);
   if(!Object.hasOwn(palette,w.color??"cyan"))throw Error("Unknown jumper color "+w.color);
 }
 return d;
}
const componentRows=c=>c.kind==="chip"?(c.pins??library[c.type].pins).length/2:({display:10,switches:12,switch:12,led:3,buzzer:3})[c.kind];

export {
  addS, bits, boardX, chip, componentRows, connect, decOut, design, digits,
  getPart, graph, library, output, palette, pinId, pinNames, presets, rail,
  railIds, regQ, rowY, rowsBottom, segmentResistance, simulate, switchPins,
  switches, tie, validate
};
