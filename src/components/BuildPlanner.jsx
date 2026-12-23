import { useState, useMemo } from "react";

import { Lightbulb, ChevronDown, ChevronUp, Hammer, CheckCircle2, ShoppingCart } from "lucide-react";

import { fmt, today, uid } from "../data/model.js";
import { buildRecord, planBuilds, plannedBuildFor } from "../data/buildPlanner.js";
import { FONT_DISPLAY, FONT_MONO, useTheme } from "./theme.js";
import { Card } from "./Card.jsx";
import { Btn } from "./Btn.jsx";

const signed=(n)=>`${n>=0?"+":"−"}${fmt(Math.abs(Math.round(n)))}`;

// Does building a PC pay more than selling its parts one by one? Uses your own sold builds, then suggests
// builds from the parts you have. It matches by value, not compatibility.
export function BuildPlanner({state,dispatch,toast}) {
  const t=useTheme();
  const [open,setOpen]=useState(false);
  const record=useMemo(()=>buildRecord(state.sales||[],state.builds||[],state.parts||[]),[state.sales,state.builds,state.parts]);
  const plan=useMemo(()=>planBuilds(state.parts||[],record),[state.parts,record]);
  const unsold=(state.builds||[]).filter(b=>!b.sold&&!b.dissolved).slice(0,5);
  const muted={fontSize:12.5,color:t.textMuted,lineHeight:1.5};
  const pctMore=Math.round((record.ratio-1)*100);

  const create=(set,index)=>{
    const cpu=set.parts.find(p=>String(p.category).toLowerCase()==="cpu");
    const name=`${cpu?.name||"Planned"} build${plan.sets.length>1?` #${index+1}`:""}`;
    dispatch({type:"CREATE_BUILD",build:{id:uid(),name,partIds:set.parts.map(p=>p.id),date:today()}});
    toast(`"${name}" created. Check that the CPU, motherboard and RAM fit each other.`);
  };

  return (
    <Card>
      <button type="button" onClick={()=>setOpen(o=>!o)} aria-expanded={open} className="bl-focusable"
        style={{all:"unset",cursor:"pointer",display:"flex",gap:10,alignItems:"flex-start",width:"100%",boxSizing:"border-box"}}>
        <Lightbulb size={18} style={{color:t.accent,flexShrink:0,marginTop:2}} aria-hidden="true"/>
        <span style={{flex:1}}>
          <span style={{display:"block",fontWeight:700,fontSize:14,color:t.text,fontFamily:FONT_DISPLAY}}>Build planner</span>
          <span style={{display:"block",...muted}}>
            {record.n===0
              ?"Sell a build to learn how much more a build earns than its parts."
              :`Your ${record.n} sold build${record.n===1?"":"s"} went for ${Math.abs(pctMore)}% ${pctMore>=0?"more":"less"} than their parts' market value (${signed(record.avgUplift)} each). ${record.wins} of ${record.n} sold for more.`}
          </span>
        </span>
        {open?<ChevronUp size={18} aria-hidden="true"/>:<ChevronDown size={18} aria-hidden="true"/>}
      </button>

      {open&&(
        <div style={{marginTop:14,display:"flex",flexDirection:"column",gap:14}}>
          {!plan.basedOnHistory&&<div style={{...muted,fontSize:12}}>Fewer than 3 builds sold so far, so the planner assumes a build sells for the same as its parts. It will use your real results as you sell more.</div>}

          <div>
            <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:6}}>What you could build from your stock</div>
            {plan.sets.length===0?(
              <div style={muted}>Not enough parts yet. You're short on <strong>{plan.limiting.category}</strong>. A build needs a CPU, motherboard, RAM, PSU and case.</div>
            ):(<>
              <div style={{...muted,fontSize:12,marginBottom:8}}>
                {plan.sets.length} possible build{plan.sets.length===1?"":"s"}, limited by {plan.limiting.category}. CPU and motherboard sockets are matched when recognized; still double-check RAM and case clearance.
              </div>
              {plan.sets.slice(0,5).map((set,i)=>(
                <div key={set.parts.map(p=>p.id).join()} style={{border:`1px solid ${t.border}`,borderRadius:10,padding:12,marginBottom:8}}>
                  {set.socket&&(
                    <div style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:t.positive,background:t.positiveSoft,border:`1px solid ${t.positiveSoftBorder}`,borderRadius:99,padding:"2px 8px",marginBottom:8}}>
                      <CheckCircle2 size={12}/>{set.socket} matched
                    </div>
                  )}
                  <div style={{fontSize:12.5,color:t.text,lineHeight:1.6}}>
                    {set.parts.map(p=><div key={p.id}><span style={{color:t.textMuted}}>{p.category}</span> · {p.name}</div>)}
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:"4px 12px",marginTop:10,fontSize:12.5}}>
                    <span style={{color:t.textMuted}}>Parts sold separately</span><span style={{color:t.text,fontFamily:FONT_MONO}}>{fmt(set.partsValue)}</span>
                    <span style={{color:t.textMuted}}>As a build (expected)</span><span style={{color:t.text,fontFamily:FONT_MONO}}>{fmt(set.expectedPrice)}</span>
                    <span style={{color:t.textMuted}}>You'd earn as a build / separately</span>
                    <span style={{color:set.profitAsBuild>=set.profitSeparately?t.positive:t.warning,fontFamily:FONT_MONO}}>{fmt(set.profitAsBuild)} / {fmt(set.profitSeparately)}</span>
                  </div>
                  <div style={{marginTop:10}}><Btn small variant="ghost" icon={Hammer} onClick={()=>create(set,i)}>Create this build</Btn></div>
                </div>
              ))}
              {plan.sets.length>5&&<div style={{...muted,fontSize:12}}>and {plan.sets.length-5} more.</div>}
            </>)}
          </div>

          {plan.restockNeeds?.length>0&&(
            <div>
              <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:6,display:"flex",alignItems:"center",gap:6}}>
                <ShoppingCart size={14} style={{color:t.accent}}/>Restock to unlock more builds
              </div>
              <div style={{border:`1px solid ${t.border}`,borderRadius:10,padding:"4px 12px"}}>
                {plan.restockNeeds.map((item,idx)=>(
                  <div key={item.label} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,fontSize:12.5,padding:"7px 0",borderTop:idx===0?"none":`1px solid ${t.border}`,color:t.text}}>
                    <div>
                      <strong>{item.qty}× {item.label}</strong>
                      <span style={{color:t.textMuted,marginLeft:6,fontSize:11.5}}>{item.reason}</span>
                    </div>
                    {item.estUnitCost>0&&(
                      <span style={{fontFamily:FONT_MONO,fontSize:12,color:t.textMuted,whiteSpace:"nowrap"}}>
                        ~{fmt(item.estUnitCost*item.qty)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {unsold.length>0&&(
            <div>
              <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:6}}>Your unsold builds</div>
              {unsold.map(b=>{
                const r=plannedBuildFor(b,state.parts,record);
                return <div key={b.id} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:12.5,padding:"6px 0",borderTop:`1px solid ${t.border}`,color:t.text}}>
                  <span>{b.name}</span>
                  <span style={{fontFamily:FONT_MONO,whiteSpace:"nowrap"}}>{fmt(r.expectedPrice)} <span style={{color:t.textMuted}}>vs {fmt(r.partsValue)} parts</span></span>
                </div>;
              })}
            </div>
          )}

          {record.rows.length>0&&(
            <div>
              <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:6}}>Builds you sold, versus their parts</div>
              {record.rows.slice(0,6).map((r,i)=>(
                <div key={`${r.name}-${r.salePrice}-${i}`} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:12.5,padding:"6px 0",borderTop:`1px solid ${t.border}`,color:t.text}}>
                  <span>{r.name}</span>
                  <span style={{fontFamily:FONT_MONO,whiteSpace:"nowrap",color:r.uplift>=0?t.positive:t.negative}}>{signed(r.uplift)} <span style={{color:t.textMuted}}>({fmt(r.salePrice)})</span></span>
                </div>
              ))}
              {record.rows.length>6&&<div style={{...muted,fontSize:12,marginTop:4}}>and {record.rows.length-6} more.</div>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
