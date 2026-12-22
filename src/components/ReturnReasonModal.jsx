import { useState } from "react";

import { Undo2, Check } from "lucide-react";

import { fmt } from "../data/model.js";
import { MISTAKE_REASON, CUSTOMER_REASONS } from "../data/returns.js";
import { FONT_DISPLAY, useTheme } from "./theme.js";
import { ModalShell } from "./ModalShell.jsx";
import { Btn } from "./Btn.jsx";
import { Inp } from "./Inp.jsx";

function Choice({selected,onSelect,name,title,hint,children}) {
  const t=useTheme();
  return (
    <label style={{display:"flex",alignItems:"flex-start",gap:9,cursor:"pointer",padding:"10px",borderRadius:8,
      border:`1px solid ${selected?t.accentSoftBorder:t.border}`,background:selected?t.accentSoft:"transparent"}}>
      <input type="radio" name={name} checked={selected} onChange={onSelect} style={{accentColor:t.accent,marginTop:2}}/>
      <span>
        <span style={{color:t.text,fontSize:13,display:"block",fontWeight:600}}>{title}</span>
        {hint&&<span style={{color:t.textFaint,fontSize:11.5,lineHeight:1.4,display:"block"}}>{hint}</span>}
        {children}
      </span>
    </label>
  );
}

// Asks what really happened. "Mistake" = you entered the sale wrongly; "customer" = a buyer sent it back or backed out.
// onConfirm({kind, reason, cost, disposition}). With classifyOnly it just labels an older return (nothing moves).
export function ReturnReasonModal({title,sale,onConfirm,onCancel,classifyOnly=false}) {
  const t=useTheme();
  const [kind,setKind]=useState("");
  const [reason,setReason]=useState(CUSTOMER_REASONS[0]);
  const [other,setOther]=useState("");
  const [cost,setCost]=useState("");
  const [disposition,setDisposition]=useState("reactivate");
  const isBuildSale=!!sale.buildId&&!classifyOnly;
  const amount=Math.max(0,Number(cost)||0);
  const confirm=()=>onConfirm({
    kind,
    reason:kind==="mistake"?MISTAKE_REASON:(reason==="Other"?(other.trim()||"Other"):reason),
    cost:kind==="customer"?amount:0,
    disposition:isBuildSale?disposition:undefined,
  });
  return (
    <ModalShell onClose={onCancel} label={title}>
      <div style={{fontWeight:700,fontSize:16,color:t.text,marginBottom:6,fontFamily:FONT_DISPLAY}}>{title}</div>
      <div style={{fontSize:13,color:t.textMuted,marginBottom:14,lineHeight:1.5}}>
        {classifyOnly
          ? `"${sale.name}" was returned earlier without saying why. What was it?`
          : isBuildSale
            ? `"${sale.name}" was sold as a build. The sale and profit/loss will be reversed either way. Choose what happens to the build below.`
            : `"${sale.name}" will be returned to inventory and the profit/loss reversed.`}
      </div>

      <div role="radiogroup" aria-label="What happened" style={{display:"flex",flexDirection:"column",gap:7,marginBottom:14}}>
        <Choice name="return-kind" selected={kind==="mistake"} onSelect={()=>setKind("mistake")} title="I entered it by mistake"
          hint="Nothing was wrong with the item or the buyer. It won't count as a return."/>
        <Choice name="return-kind" selected={kind==="customer"} onSelect={()=>setKind("customer")} title="A customer returned it"
          hint="The buyer sent it back or backed out. It counts in your return stats."/>
      </div>

      {kind==="customer"&&(
        <div style={{marginBottom:14}}>
          <div style={{fontSize:12,color:t.textMuted,fontWeight:600,marginBottom:8}}>Why?</div>
          <div role="radiogroup" aria-label="Reason" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:10}}>
            {CUSTOMER_REASONS.map(r=>(
              <Choice key={r} name="return-reason" selected={reason===r} onSelect={()=>setReason(r)} title={r}/>
            ))}
          </div>
          {reason==="Other"&&<div style={{marginBottom:10}}><Inp label="Specify reason" value={other} onChange={e=>setOther(e.target.value)} placeholder="What happened?"/></div>}
          <Inp label="What did this return cost you? (₱)" type="number" min="0" step="0.01" value={cost} onChange={e=>setCost(e.target.value)} placeholder="0"/>
          <div style={{fontSize:11.5,color:t.textFaint,marginTop:5,lineHeight:1.4}}>
            A refund you kept, shipping, a repair. Leave it empty if there was no cost. {amount>0?`${fmt(amount)} is added to your expenses as "Returns".`:""}
          </div>
        </div>
      )}

      {isBuildSale&&(
        <div style={{marginBottom:14}}>
          <div style={{fontSize:12,color:t.textMuted,fontWeight:600,marginBottom:8}}>What should happen to the build?</div>
          <div role="radiogroup" aria-label="Build disposition" style={{display:"flex",flexDirection:"column",gap:7}}>
            <Choice name="build-disposition" selected={disposition==="reactivate"} onSelect={()=>setDisposition("reactivate")} title="Put it back in Builds"
              hint="The PC is still assembled. Make it sellable again as one unit."/>
            <Choice name="build-disposition" selected={disposition==="disassemble"} onSelect={()=>setDisposition("disassemble")} title="Disassemble into inventory"
              hint="Break the build apart. Each part becomes individually available."/>
          </div>
        </div>
      )}

      <div style={{display:"flex",flexDirection:"column",gap:8,marginTop:6}}>
        <Btn variant={classifyOnly?"primary":"warn"} icon={classifyOnly?Check:Undo2} disabled={!kind} onClick={confirm} style={{width:"100%"}}>
          {classifyOnly?"Save":"Confirm undo"}
        </Btn>
        <Btn variant="ghost" onClick={onCancel} style={{width:"100%"}}>Cancel</Btn>
      </div>
    </ModalShell>
  );
}
