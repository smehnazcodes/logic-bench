import {
  chip, componentRows, connect, decOut, design, getPart, library, output,
  pinId, rail, switches, tie, validate
} from "./circuit.js";

function assignmentLines(source){
 return source.replace(/&#(?:x20|32);|&nbsp;/gi," ")
   .replace(/&lt;/gi,"<").replace(/&gt;/gi,">")
   .replace(/←|<\s*[-–—]/g,"<-").replace(/→|[-–—]\s*>/g,"->")
   .replace(/∼|˜/g,"~").replace(/\\([.*~])/g,"$1").replace(/\*\*/g,"")
   .split(/\r?\n/).map(line=>line.replace(/\\\s*$/,"").trim());
}
function parsePinout(line,lineNumber){
 const content=line.replace(/\(pin\b[^()]*\b(?:nc|not connected)\s*\)/gi,"");
 const matches=[...content.matchAll(/\bpin\s+(\d+)\s*(?:\(([^()]*)\))?/gi)];
 const entries=[],pending=[];
 for(const [i,match] of matches.entries()){
   pending.push({pin:Number(match[1]),name:match[2]?.trim(),lineNumber});
   const end=match.index+match[0].length;
   const text=content.slice(end,matches[i+1]?.index??content.length).trim();
   const relation=text.match(/^(<-|->|=|:)\s*(.*?)\s*[,;.]?$/);
   if(relation){
     const [,direction,signal]=relation;
     if(!signal)throw Error("Line "+lineNumber+". A pin connection needs a signal.");
     entries.push(...pending.splice(0).map(pin=>({...pin,direction,signal})));
   }else if(/^(?:nc|n\/c|not connected|unconnected)\b/i.test(text)){
     pending.length=0;
   }else if(text!==","&&text!==";"&&!/^,?\s*and$/i.test(text)&&text!==""){
     throw Error("Line "+lineNumber+". Use <-, ->, or = after the pin number.");
   }
 }
 if(pending.length&&!/\b(?:unused|nc|n\/c|not connected|unconnected)\b/i.test(content)){
   throw Error("Line "+lineNumber+". Specify a connection or mark the pin NC.");
 }
 return entries;
}
function parseProseAssignment(lines){
 const title=lines.find(line=>/^assignment\s*:/i.test(line))?.replace(/^assignment\s*:\s*/i,"")||"Custom assignment";
 const d=design(title);
 const chips=[],inputs=new Map();
 function addInputs(description){
   const names=description.split(/[(:=]/,1)[0].trim();
   if(!/^[\w,\s]+$/.test(names))return;
   for(const name of names.split(/\s*(?:,|\band\b)\s*/i)){
     if(/^\w+$/.test(name))inputs.set(name.toLowerCase(),name);
   }
 }
 let section=null;
 for(const [index,line] of lines.entries()){
   const paragraph=line.replace(/^[-*•]\s+/,"");
   const heading=paragraph.replace(/^\d+[.)]\s+/,"");
   const header=heading.match(/^(?:\*\*)?([A-Za-z][\w-]*)\s*:\s*(?:\*\*)?\s*([A-Za-z0-9-]+)/);
   if(/^switches\b|^inputs\s*:/i.test(heading)){
     section="switches";
     const inline=heading.match(/:\s*(.+)$/);
     if(inline)addInputs(inline[1]);
     continue;
   }
   if(header&&(getPart(header[2])||/^(?:IC|U)\d+$/i.test(header[1]))){
     const [,id,partNumber]=header;
     const type=getPart(partNumber);
     if(!type)throw Error("Line "+(index+1)+". "+partNumber+" has no simulation model. Use a custom DIP and logic rules for that part.");
     if(["SW","SEG"].includes(id.toUpperCase())||chips.some(c=>c.id.toLowerCase()===id.toLowerCase()))throw Error("Line "+(index+1)+". Choose a unique IC identifier.");
     section={id,type,pins:[]};
     chips.push(section);
     continue;
   }
   if(/^\d+[.)]\s+/.test(paragraph)||/^(?:outputs|display|connections|components)\s*:/i.test(heading)&&!/^outputs\s*:\s*pin\b/i.test(heading)){
     section=null;
     continue;
   }
   if(section==="switches"&&/^[-*•]\s+/.test(line)){
     addInputs(paragraph);
   }else if(section&&section!=="switches"&&/\bpin\s+\d+/i.test(paragraph)){
     section.pins.push(...parsePinout(paragraph,index+1));
   }
 }
 if(!chips.length)throw Error("Add an IC heading such as IC1: SN74HC04, followed by its pin connections.");
 if(!chips.some(c=>c.pins.length))throw Error("List pin connections using Pin 1 <- input and Pin 2 -> output.");
 if(inputs.size){
   switches(d,[...inputs.values()],"L",7);
 }
 const orderedAdder=chips.map(c=>c.type).join(",")==="HC04,HC157,HC283,CD4511B";
 const placements=orderedAdder?[["L",26],["L",46],["R",9],["R",31]]:layoutAssignment(chips,inputs.size);
 const sources=new Map([...inputs].map(([key,name])=>[key,"SW."+name]));
 const sinks=[],monitors=[],segments=[];
 for(const [index,spec] of chips.entries()){
   const [board,row]=placements[index];
   const component=chip(d,spec.id,spec.type,board,row);
   const model=library[spec.type];
   for(const {pin,name,direction,signal,lineNumber} of spec.pins){
     if(pin<1||pin>model.pins.length)throw Error("Line "+lineNumber+". "+spec.id+" has no pin "+pin+".");
     const id=pinId(spec.id,pin);
     if(/^(?:nc|n\/c|not connected|unconnected)\b/i.test(signal))continue;
     let supply;
     if(/^(?:\+?5\s*v(?:\s*(?:vcc|dc))?|vcc|vdd|high|logic\s+1)$/i.test(signal))supply="VCC";
     if(/^(?:(?:common\s+)?gnd|ground|vss|0\s*v|low|logic\s+0)$/i.test(signal))supply="GND";
     if(supply){
       if(!d.wires.some(w=>w.to===id&&w.label===supply))tie(d,board,spec.id,pin,supply==="VCC");
       continue;
     }
     const isOutput=direction==="->"||(["=",":"].includes(direction)&&model.out.includes(pin));
     if(!isOutput){
       const key=signal.match(/^[~!\w-]+$/)?.[0]?.toLowerCase();
       if(!key)throw Error("Line "+lineNumber+". Use a named input signal or supply.");
       sinks.push({id,key,signal,lineNumber});
     }else if(spec.type==="CD4511B"&&decOut.includes(pin)&&(
       /\b(?:common\b|7[-\s]?seg(?:ment)?\b|display\b)/i.test(signal)||/^[a-g]$/i.test(signal)
     )){
       const segment=signal.match(/(?:^|[.\s])([a-g])$/i)?.[1]?.toLowerCase()??(name?.match(/^[a-g]$/i)?.[0]?.toLowerCase()||"abcdefg"[decOut.indexOf(pin)]);
       segments.push({id,segment});
     }else{
       const match=signal.match(/^([~!\w-]+)(?:\s+(.*))?$/);
       if(!match||match[2]&&!/\b(?:led|probe|buzzer)\b/i.test(match[2]))throw Error("Line "+lineNumber+". Use a named output, LED, buzzer, or display connection.");
       const [,net,description=""]=match;
       const key=net.toLowerCase();
       if(sources.has(key)&&sources.get(key)!==id)throw Error("Line "+lineNumber+". More than one output drives "+net+".");
       sources.set(key,id);
       if(description)monitors.push({net,id,kind:/\bbuzzer\b/i.test(description)?"buzzer":"led"});
     }
     component.aliases[pin]=name?name+" · "+signal.replace(/\s+(?:LED|Probe|Buzzer)\b.*$/i,""):signal;
     if(segments.at(-1)?.id===id)component.aliases[pin]=segments.at(-1).segment;
   }
 }
 for(const sink of sinks){
   const source=sources.get(sink.key);
   if(!source)throw Error("Line "+sink.lineNumber+". No switch or output drives "+sink.signal+".");
   const color=sink.key.startsWith("~")?"rose":sink.key==="sub"||sink.key.startsWith("mux_")?"amber":/^b\d+$/.test(sink.key)?"violet":/^s\d+$/.test(sink.key)?"green":"cyan";
   connect(d,source,sink.id,color,sink.signal);
 }
 if(segments.length){
   const driven=new Set(segments.map(({segment})=>segment));
   if(driven.size!==segments.length)throw Error("More than one output drives a display segment.");
   output(d,"SEG","display","R",51,"green","7-seg · common cathode");
   for(const {id,segment} of segments)connect(d,id,"SEG."+segment,"green",segment);
 }
 for(const [index,{net,id,kind}] of monitors.entries()){
   const hasDisplay=segments.length>0;
   const row=(hasDisplay?55:51)+index*4;
   if(row>61)throw Error("Too many indicator outputs for the available board rows.");
   const monitorId="OUT_"+(index+1);
   output(d,monitorId,kind,"R",row,"amber",net);
   if(hasDisplay)d.components.at(-1).offset=310;
   connect(d,id,monitorId+".IN","amber",net);
 }
 return validate(d);
}
function layoutAssignment(chips,hasSwitches){
 const positions=[];
 const next={L:hasSwitches?24:8,R:8};
 let board="L";
 for(const {type} of chips){
   const rows=library[type].pins.length/2;
   if(next[board]+rows>48)board=board==="L"?"R":"L";
   if(next[board]+rows>48)throw Error("The listed ICs do not fit before the output area. Use line commands or JSON to set board rows.");
   positions.push([board,next[board]]);
   next[board]+=rows+5;
   board=board==="L"?"R":"L";
 }
 return positions;
}

function parseAssignment(source){
 if(source.trim().startsWith("{")){
   const d=JSON.parse(source);
   for(const c of Array.isArray(d?.components)?d.components:[]){
     const oldHeight=c?.kind==="switch"?6:c?.kind==="switches"?7:0;
     if(oldHeight&&Number.isInteger(c.row)&&c.row+oldHeight<=64)c.row=Math.min(c.row,64-componentRows(c));
   }
   return validate(d);
 }
 const lines=assignmentLines(source);
 if(lines.some(line=>/^(?:\*\*)?assignment\s*:/i.test(line))||
    lines.some(line=>/^\s*(?:\d+[.)]\s*)?(?:IC|U)\d+\s*:/i.test(line)))return parseProseAssignment(lines);
 const d=design("Custom assignment");
 for(const [i,line] of source.split(/\r?\n/).entries()){
   const content=line.replace(/(^|\s)#.*$/,"").trim();
   if(!content)continue;
   const [cmd,...args]=content.split(/\s+/);
   const [id,a,b,c,...rest]=args;
   try{
     if(cmd==="title"&&args.length)d.title=args.join(" ");
     else if(cmd==="chip"&&args.length===4&&getPart(a))chip(d,id,getPart(a),b,+c);
     else if(cmd==="dip"&&args.length>=5)d.components.push({id,kind:"chip",type:"custom",name:a,board:b,row:+c,pins:rest.join("").split(",")});
     else if(cmd==="switch"&&args.length===3){
       d.components.push({id,kind:"switch",board:a,row:+b,title:id});
       connect(d,rail(a,"VCC"),id+".VCC","red","+5 V",true);
       connect(d,rail(a,"GND","R"),id+".GND","blue","GND",true);
     }
     else if(["led","buzzer","display"].includes(cmd)&&args.length>=3&&args.length<=4)output(d,id,cmd,a,+b,c);
     else if(cmd==="wire"&&a==="->"&&args.length>=3)connect(d,id,b,c??"cyan",rest.join(" "));
     else if(cmd==="rule"&&args.length>=2){
       const [chipId,pin]=id.split("."),component=d.components.find(item=>item.id===chipId&&item.kind==="chip");
       if(!component||!pin)throw Error("Declare the DIP before its rules.");
       (component.rules??={})[pin]=args.slice(1).join("");
     }
     else throw Error("Unknown command or missing arguments. See assignment syntax.");
   }catch(error){throw Error("Line "+(i+1)+". "+error.message);}
 }
 if(!d.components.length)throw Error("Declare at least one component.");
 return validate(d);
}
const example=`Assignment: 4-Bit Adder/Subtractor Circuit with 7-Segment Display (5V VCC, Common GND)

Components & Pinouts:
1. Switches (Inputs):
   - A3, A2, A1, A0 (4-bit operand A, with bias/pull-down resistors)
   - B3, B2, B1, B0 (4-bit operand B, with bias/pull-down resistors)
   - sub (1-bit mode control: 0 = ADD, 1 = SUB)

2. IC1: SN74HC04 (14-Pin DIP Hex Inverter)
   - Pin 14 = +5V, Pin 7 = GND
   - Pin 1 (1A) <- B0, Pin 2 (1Y) -> ~B0
   - Pin 3 (2A) <- B1, Pin 4 (2Y) -> ~B1
   - Pin 5 (3A) <- B2, Pin 6 (3Y) -> ~B2
   - Pin 9 (4A) <- B3, Pin 8 (4Y) -> ~B3
   - Unused inputs Pin 11 (5A), Pin 13 (6A) -> GND (Pin 10, Pin 12 nc)

3. IC2: SN74HC157 (16-Pin DIP Quad 2-to-1 Multiplexer)
   - Pin 16 = +5V, Pin 8 = GND
   - Pin 1 (SELECT) <- sub
   - Pin 15 (/G ENABLE) -> GND
   - Channel 0: Pin 2 (1A) <- B0, Pin 3 (1B) <- ~B0, Pin 4 (1Y) -> MUX_B0
   - Channel 1: Pin 5 (2A) <- B1, Pin 6 (2B) <- ~B1, Pin 7 (2Y) -> MUX_B1
   - Channel 2: Pin 11 (3A) <- B2, Pin 10 (3B) <- ~B2, Pin 9 (3Y) -> MUX_B2
   - Channel 3: Pin 14 (4A) <- B3, Pin 13 (4B) <- ~B3, Pin 12 (4Y) -> MUX_B3

4. IC3: CD74HC283 (16-Pin DIP 4-Bit Binary Full Adder)
   - Pin 16 = +5V, Pin 8 = GND
   - Pin 7 (C0 / Cin) <- sub
   - Bit 0: Pin 5 (A1) <- A0, Pin 6 (B1) <- MUX_B0, Pin 4 (S1) -> S0
   - Bit 1: Pin 3 (A2) <- A1, Pin 2 (B2) <- MUX_B1, Pin 1 (S2) -> S1
   - Bit 2: Pin 14 (A3) <- A2, Pin 15 (B3) <- MUX_B2, Pin 13 (S3) -> S2
   - Bit 3: Pin 12 (A4) <- A3, Pin 11 (B4) <- MUX_B3, Pin 10 (S4) -> S3
   - Carry Out: Pin 9 (C4 / Cout) -> Cout LED / Probe

5. IC4: CD4511B (16-Pin DIP BCD-to-7-Segment Latch/Decoder/Driver)
   - Pin 16 = +5V, Pin 8 = GND
   - Pin 3 (/LT) -> +5V, Pin 4 (/BL) -> +5V, Pin 5 (LE) -> GND
   - Pin 7 (A / LSB) <- S0
   - Pin 1 (B) <- S1
   - Pin 2 (C) <- S2
   - Pin 6 (D / MSB) <- S3
   - Outputs: Pin 13 (a), Pin 12 (b), Pin 11 (c), Pin 10 (d), Pin 9 (e), Pin 15 (f), Pin 14 (g) -> Common cathode 7-segment display`;

export { example, parseAssignment };
