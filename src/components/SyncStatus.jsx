

import { Check, AlertTriangle, Loader2 } from "lucide-react";


export function SyncStatus({saveStatus,t,compact,onRefresh}) {
  if(saveStatus==="conflict"){
    return (
      <button type="button" onClick={onRefresh} title="Another device saved newer changes — click to reload"
        style={{display:"inline-flex",alignItems:"center",gap:5,background:t.warningSoft,border:`1px solid ${t.warningSoftBorder}`,
          borderRadius:99,padding:"2px 8px",cursor:"pointer",color:t.warning,fontSize:10.5,fontWeight:700,whiteSpace:"nowrap"}}>
        <AlertTriangle size={12} color={t.warning}/>
        {compact?"Reload":"Newer data · Reload"}
      </button>
    );
  }
  const cfg=saveStatus==="saving"?{icon:Loader2,color:t.warning,label:"Saving…",spin:true}
    :saveStatus==="error"?{icon:AlertTriangle,color:t.negative,label:"Save failed",spin:false}
    :{icon:Check,color:t.positive,label:"Synced",spin:false};
  return (
    <div style={{display:"flex",alignItems:"center",gap:5}} role="status" aria-live="polite">
      <cfg.icon size={12} color={cfg.color} className={cfg.spin?"bl-spin":undefined}/>
      {!compact&&<span style={{fontSize:10.5,fontWeight:600,color:cfg.color,whiteSpace:"nowrap"}}>{cfg.label}</span>}
    </div>
  );
}

