import { CheckCircle2, AlertTriangle } from "lucide-react";

import { fmt } from "../data/model.js";
import { FONT_MONO, useTheme } from "./theme.js";

const plural=(n,word)=>`${n} ${word}${n===1?"":"s"}`;

// "Most you should pay", from what the item is worth and your target margin, plus a warning for
// categories where you have lost money or had customer returns before. `advice` comes from buyAdvice().
export function MaxPriceCard({advice,worth,targetMargin,perUnit=false}) {
  const t=useTheme();
  const profit=Math.round(advice.expectedProfit);
  const margin=Math.round(advice.expectedMarginPct);
  let status=null;
  if(advice.status==="ok")status={color:t.positive,icon:CheckCircle2,text:`Within your limit, ${fmt(advice.underBy)} to spare. You'd earn about ${fmt(profit)} (${margin}%).`};
  if(advice.status==="over")status={color:profit<0?t.negative:t.warning,icon:AlertTriangle,
    text:profit<0
      ?`${fmt(advice.overBy)} over your limit. At this price you'd lose about ${fmt(-profit)}.`
      :`${fmt(advice.overBy)} over your limit. You'd earn about ${fmt(profit)} (${margin}%) instead of ${targetMargin}%.`};
  return (
    <div role="group" aria-label="Most you should pay" style={{marginTop:16,background:t.surfaceSunken,borderRadius:10,padding:14,border:`1px solid ${t.border}`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:10,flexWrap:"wrap"}}>
        <div style={{fontSize:12.5,color:t.textMuted,fontWeight:600}}>Most you should pay{perUnit?" (each)":""}</div>
        <div style={{fontSize:22,fontWeight:700,fontFamily:FONT_MONO,color:t.text}}>{fmt(advice.maxPay)}</div>
      </div>
      <div style={{fontSize:11.5,color:t.textFaint,marginTop:2}}>Worth {fmt(worth)}, with your {targetMargin}% target margin.</div>
      {status&&(
        <div style={{display:"flex",gap:7,alignItems:"flex-start",marginTop:10,fontSize:12.5,color:status.color,fontWeight:600,lineHeight:1.45}}>
          <status.icon size={15} style={{flexShrink:0,marginTop:1}} aria-hidden="true"/><span>{status.text}</span>
        </div>
      )}
      {advice.warnings.map(w=>(
        <div key={w.category} style={{display:"flex",gap:7,alignItems:"flex-start",marginTop:8,fontSize:12.5,color:t.warning,lineHeight:1.45}}>
          <AlertTriangle size={15} style={{flexShrink:0,marginTop:1}} aria-hidden="true"/>
          <span>
            <strong>{w.category}:</strong>{" "}
            {[w.lossCount>0&&`you lost ${fmt(w.lossTotal)} on ${plural(w.lossCount,"sale")}`,
              w.returnCount>0&&`${plural(w.returnCount,"sale")} came back from customers${w.returnCost>0?` (cost ${fmt(w.returnCost)})`:""}`].filter(Boolean).join(", and ")}. Be careful with this price.
          </span>
        </div>
      ))}
    </div>
  );
}
