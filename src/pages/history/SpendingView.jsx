import { useState, useMemo } from "react";

import { Pencil, Trash2, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { fmt, accountLabel, parseAppDate } from "../../data/model.js";
import { periodRange, summarizeSpending } from "../../data/spending.js";
import { FONT_BODY, FONT_MONO, useTheme, Card, Segmented, StatBox, IconBtn, Btn, ConfirmModal, AddExpenseModal } from "../../components/index.js";

const PERIODS=[["week","Week"],["month","Month"],["lastMonth","Last month"],["all","All"]];
const TITLES={week:"Spent this week",month:"Spent this month",lastMonth:"Spent last month",all:"Spent in total"};
const shortDate=(v)=>parseAppDate(v)?.toLocaleDateString("en-PH",{month:"short",day:"numeric"})||"";

export function SpendingView({state,dispatch,toast}) {
  const t=useTheme();
  const [period,setPeriod]=useState("month");
  const [cat,setCat]=useState(null);
  const [sort,setSort]=useState("newest");
  const [editing,setEditing]=useState(null);
  const [deleting,setDeleting]=useState(null);
  const range=useMemo(()=>periodRange(period),[period]);
  const s=useMemo(()=>summarizeSpending(state.expenses||[],range),[state.expenses,range]);
  const activeCat=s.categories.some(c=>c.name===cat)?cat:null;
  const shown=useMemo(()=>{
    const list=activeCat?s.entries.filter(e=>(e.category||"Uncategorised")===activeCat):s.entries;
    const byDate=(a,b)=>(parseAppDate(b.date)||0)-(parseAppDate(a.date)||0);
    return [...list].sort(sort==="biggest"?(a,b)=>b.amount-a.amount||byDate(a,b):byDate);
  },[s,activeCat,sort]);

  const diff=s.prevTotal==null?null:s.total-s.prevTotal;
  const biggest=s.entries.reduce((m,e)=>(!m||e.amount>m.amount?e:m),null);
  const muted={fontSize:12.5,color:t.textMuted};
  return (
    <div style={{display:"flex",flexDirection:"column",gap:14}}>
      {editing&&<AddExpenseModal expense={editing} dispatch={dispatch} toast={toast} onClose={()=>setEditing(null)}/>}
      {deleting&&<ConfirmModal title="Delete this expense?" confirmLabel="Delete expense"
        message={`${fmt(deleting.amount)} (${deleting.description||deleting.category||"expense"}) will be removed and returned to ${accountLabel(deleting.account)}.`}
        onConfirm={()=>{dispatch({type:"DELETE_EXPENSE",id:deleting.id});toast("Expense deleted");setDeleting(null);}} onCancel={()=>setDeleting(null)}/>}

      <Segmented ariaLabel="Spending period" value={period} onChange={setPeriod} options={PERIODS}/>

      <Card>
        <div style={muted}>{TITLES[period]}</div>
        <div style={{fontSize:30,fontWeight:700,fontFamily:FONT_MONO,color:t.text,margin:"4px 0 6px"}}>{fmt(s.total)}</div>
        {diff!=null&&(s.prevTotal===0
          ?<div style={muted}>Nothing was logged {range.prevLabel}.</div>
          :<div style={{...muted,display:"flex",alignItems:"center",gap:5,color:diff>0?t.negative:diff<0?t.positive:t.textMuted,fontWeight:600}}>
            {diff>0?<ArrowUpRight size={15}/>:diff<0?<ArrowDownRight size={15}/>:null}
            {diff===0?`Same as ${range.prevLabel}`:`${fmt(Math.abs(diff))} ${diff>0?"more":"less"} than ${range.prevLabel} (${diff>0?"+":"−"}${Math.abs(Math.round(diff/s.prevTotal*100))}%)`}
          </div>)}
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginTop:14}}>
          <StatBox label="Daily average" value={fmt(s.dailyAvg)}/>
          <StatBox label="Entries" value={s.count}/>
          <StatBox label="Biggest" value={biggest?fmt(biggest.amount):"—"} sub={biggest?(biggest.description||biggest.category||""):undefined}/>
        </div>
      </Card>

      {s.count===0?(
        <Card><div style={{...muted,textAlign:"center",padding:"18px 0"}}>No expenses logged for this period yet. Use <strong>Expense</strong> on the Dashboard to add one.</div></Card>
      ):(<>
        <Card>
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:2}}>Where it went</div>
          <div style={{...muted,fontSize:12,marginBottom:10}}>Tap a category to see just its entries.</div>
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            {s.categories.map(c=>{
              const on=activeCat===c.name;
              return <button key={c.name} type="button" aria-pressed={on} onClick={()=>setCat(on?null:c.name)} className="bl-focusable"
                style={{textAlign:"left",minHeight:52,padding:"8px 10px",borderRadius:10,cursor:"pointer",fontFamily:FONT_BODY,
                  background:on?t.accentSoft:"transparent",border:`1px solid ${on?t.accentSoftBorder:"transparent"}`}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:13.5,color:t.text,fontWeight:600}}>
                  <span>{c.name} <span style={{color:t.textFaint,fontWeight:500}}>· {c.count}</span></span>
                  <span style={{fontFamily:FONT_MONO}}>{fmt(c.total)} <span style={{color:t.textMuted,fontWeight:500}}>{Math.round(c.share*100)}%</span></span>
                </div>
                <div style={{height:8,borderRadius:4,background:t.surfaceSunken,marginTop:7,overflow:"hidden"}}>
                  <div style={{width:`${Math.max(2,c.share*100)}%`,height:"100%",borderRadius:4,background:t.accent}}/>
                </div>
              </button>;
            })}
          </div>
        </Card>

        <Card>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:8}}>
            <div style={{fontWeight:700,fontSize:14,color:t.text}}>{activeCat||"All entries"} <span style={{color:t.textFaint,fontWeight:500}}>· {shown.length}</span></div>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              {activeCat&&<Btn small variant="ghost" onClick={()=>setCat(null)}>Show all</Btn>}
              <Segmented ariaLabel="Sort entries" value={sort} onChange={setSort} options={[["newest","Newest"],["biggest","Biggest"]]}/>
            </div>
          </div>
          {shown.map(e=>(
            <div key={e.id} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 0",borderTop:`1px solid ${t.border}`}}>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13.5,color:t.text,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.description||e.category||"Expense"}</div>
                <div style={{fontSize:11.5,color:t.textMuted}}>{shortDate(e.date)} · {e.category||"Uncategorised"} · {accountLabel(e.account)}</div>
              </div>
              <div style={{fontFamily:FONT_MONO,fontWeight:700,fontSize:13.5,color:t.text}}>{fmt(e.amount)}</div>
              <IconBtn icon={Pencil} label={`Edit expense: ${e.description||e.category||"expense"}`} size={44} onClick={()=>setEditing(e)}/>
              <IconBtn icon={Trash2} variant="danger" label={`Delete expense: ${e.description||e.category||"expense"}`} size={44} onClick={()=>setDeleting(e)}/>
            </div>
          ))}
        </Card>
      </>)}
      <div style={{fontSize:11.5,color:t.textFaint,lineHeight:1.5}}>Buying parts isn't counted here. That's stock, tracked in Inventory and the Cash ledger. Owner draws are left out too.</div>
    </div>
  );
}
