import { useState, useMemo } from "react";

import { fmt, parseAppDate } from "../../data/model.js";
import { summarizeReturns } from "../../data/returns.js";
import { FONT_MONO, useTheme, Card, Btn, StatBox, ConfirmModal, ReturnReasonModal } from "../../components/index.js";

const when=(sale)=>parseAppDate(sale.returnedAt||sale.date)?.toLocaleDateString("en-PH",{month:"short",day:"numeric"})||"";

function Ranking({title,rows}) {
  const t=useTheme();
  return (
    <div style={{flex:1,minWidth:200}}>
      <div style={{fontSize:12,color:t.textMuted,fontWeight:600,marginBottom:6}}>{title}</div>
      {rows.length===0?<div style={{fontSize:12,color:t.textFaint}}>Nothing yet</div>:rows.slice(0,6).map(r=>(
        <div key={r.name} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:13,padding:"6px 0",borderTop:`1px solid ${t.border}`,color:t.text}}>
          <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.name}</span>
          <span style={{fontFamily:FONT_MONO,whiteSpace:"nowrap"}}>{r.count} · {fmt(r.cost)}</span>
        </div>
      ))}
    </div>
  );
}

export function ReturnsView({state,dispatch,toast}) {
  const t=useTheme();
  const [sorting,setSorting]=useState(null);
  const [confirmAll,setConfirmAll]=useState(false);
  const s=useMemo(()=>summarizeReturns(state.sales||[],state.parts||[]),[state.sales,state.parts]);
  const recent=[...s.customer.sales].sort((a,b)=>(parseAppDate(b.returnedAt||b.date)||0)-(parseAppDate(a.returnedAt||a.date)||0)).slice(0,10);
  const muted={fontSize:12.5,color:t.textMuted,lineHeight:1.5};

  const markMistake=(sale)=>{dispatch({type:"CLASSIFY_RETURN",saleId:sale.id,kind:"mistake"});toast("Marked as a mistake");};
  const markAllMistakes=()=>{s.unsorted.forEach(sale=>dispatch({type:"CLASSIFY_RETURN",saleId:sale.id,kind:"mistake"}));toast(`${s.unsorted.length} returns marked as mistakes`);setConfirmAll(false);};

  return (
    <div style={{display:"flex",flexDirection:"column",gap:14}}>
      {sorting&&<ReturnReasonModal classifyOnly title="Sort this return" sale={sorting} onCancel={()=>setSorting(null)}
        onConfirm={({kind,reason,cost})=>{dispatch({type:"CLASSIFY_RETURN",saleId:sorting.id,kind,reason,returnCost:cost});toast(kind==="customer"?"Saved as a customer return":"Marked as a mistake");setSorting(null);}}/>}
      {confirmAll&&<ConfirmModal title={`Mark all ${s.unsorted.length} as mistakes?`} confirmLabel="Mark as mistakes"
        message="They will be labelled as sales you entered wrongly and undid. Nothing else changes: no cash moves."
        onConfirm={markAllMistakes} onCancel={()=>setConfirmAll(false)}/>}

      <Card>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10}}>
          <StatBox label="Customer returns" value={s.customer.count} sub={s.customer.count?`${Math.round(s.customer.rate*100)}% of sales`:"none"}/>
          <StatBox label="Return cost" value={fmt(s.customer.cost)} color={s.customer.cost>0?t.negative:undefined}/>
          <StatBox label="Mistakes undone" value={s.mistakes} sub="not returns"/>
        </div>
        <div style={{...muted,marginTop:12}}>
          A <strong>mistake</strong> is a sale you entered wrongly and undid. It costs nothing and isn't a return. A <strong>customer return</strong> is a buyer sending it back or backing out. Only those are counted above.
        </div>
      </Card>

      {s.unsorted.length>0&&(
        <Card>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:4}}>
            <div style={{fontWeight:700,fontSize:14,color:t.text}}>Needs sorting <span style={{color:t.textFaint,fontWeight:500}}>· {s.unsorted.length}</span></div>
            <Btn small variant="ghost" onClick={()=>setConfirmAll(true)}>Mark all as mistakes</Btn>
          </div>
          <div style={{...muted,marginBottom:6}}>These returns were saved without saying what happened. Tell me what each one was.</div>
          {s.unsorted.map(sale=>(
            <div key={sale.id} style={{padding:"10px 0",borderTop:`1px solid ${t.border}`}}>
              <div style={{fontSize:13.5,color:t.text,fontWeight:600}}>{sale.name}</div>
              <div style={{fontSize:11.5,color:t.textMuted,marginBottom:8}}>{when(sale)} · {fmt(sale.salePrice)}</div>
              <div style={{display:"flex",gap:8}}>
                <Btn small variant="ghost" onClick={()=>markMistake(sale)} style={{flex:1}}>It was a mistake</Btn>
                <Btn small variant="ghost" onClick={()=>setSorting(sale)} style={{flex:1}}>Customer return</Btn>
              </div>
            </div>
          ))}
        </Card>
      )}

      {s.customer.count===0?(
        <Card><div style={{...muted,textAlign:"center",padding:"14px 0"}}>No customer returns recorded{s.unsorted.length?" yet. Sort the ones above first.":"."}</div></Card>
      ):(<>
        <Card>
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:10}}>Where returns come from</div>
          <div style={{display:"flex",gap:18,flexWrap:"wrap"}}>
            <Ranking title="By category" rows={s.customer.byCategory}/>
            <Ranking title="By seller you bought from (parts only)" rows={s.customer.bySeller}/>
          </div>
        </Card>
        <Card>
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:6}}>Recent customer returns</div>
          {recent.map(sale=>(
            <div key={sale.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"8px 0",borderTop:`1px solid ${t.border}`}}>
              <div style={{minWidth:0}}>
                <div style={{fontSize:13.5,color:t.text,fontWeight:600}}>{sale.name}</div>
                <div style={{fontSize:11.5,color:t.textMuted}}>{when(sale)} · {sale.returnReason||"No reason given"}</div>
              </div>
              <div style={{fontFamily:FONT_MONO,fontSize:13,color:sale.returnCost>0?t.negative:t.textMuted,whiteSpace:"nowrap"}}>{sale.returnCost>0?`−${fmt(sale.returnCost)}`:"no cost"}</div>
            </div>
          ))}
        </Card>
      </>)}
    </div>
  );
}
