import { useEffect, useState } from "react";

import { Banknote, Minus, Wallet } from "lucide-react";
import { fmt, normalizeAccount, EXPENSE_CATEGORIES, localISODate, parseAppDate } from "../data/model.js";
import { FONT_BODY, FONT_DISPLAY, useTheme } from "./theme.js";
import { usePersistentState } from "../hooks/appHooks.js";
import { ModalShell } from "./ModalShell.jsx";
import { Btn } from "./Btn.jsx";
import { Inp } from "./Inp.jsx";
import { Segmented } from "./Segmented.jsx";

function Chip({selected,onClick,children}) {
  const t=useTheme();
  return <button type="button" role="radio" aria-checked={selected} onClick={onClick} className="bl-focusable"
    style={{minHeight:44,padding:"0 14px",borderRadius:10,flexShrink:0,whiteSpace:"nowrap",fontSize:13.5,fontWeight:600,fontFamily:FONT_BODY,cursor:"pointer",
      border:`1px solid ${selected?"transparent":t.border}`,background:selected?t.accentStrong:t.surfaceSunken,color:selected?t.accentContrast:t.text}}>{children}</button>;
}

// Add a new expense, or edit one when `expense` is passed. `expenses` powers the one-tap "recent" repeats.
export function AddExpenseModal({onClose,dispatch,toast,expense,expenses=[]}) {
  const t=useTheme();
  const editing=!!expense;
  const [lastAccount,setLastAccount]=usePersistentState("pctrader:lastExpenseAccount","bank");
  const [account,setAccount]=useState(editing?normalizeAccount(expense.account):lastAccount);
  const [amount,setAmount]=useState(editing?String(expense.amount):"");
  const [category,setCategory]=useState(editing?expense.category||"":"");
  const [desc,setDesc]=useState(editing?expense.description||"":"");
  const [date,setDate]=useState(localISODate(editing?parseAppDate(expense.date)||new Date():new Date()));
  const [attempted,setAttempted]=useState(false);
  const numericAmount=Number(amount);
  // The dialog helper focuses its first button on open; put the cursor in the amount field after it has.
  useEffect(()=>{document.getElementById("expense-amount")?.focus();},[]);

  const recent=[];
  if(!editing){
    const seen=new Set();
    for(let i=expenses.length-1;i>=0&&recent.length<4;i--){
      const e=expenses[i];
      const key=`${e.category}|${e.description}|${e.amount}`;
      if(!e.category||!(Number(e.amount)>0)||seen.has(key))continue;
      seen.add(key);recent.push(e);
    }
  }

  const handleSave=()=>{
    setAttempted(true);
    if(!(numericAmount>0)||!category)return toast("Enter an amount and pick a category","error");
    dispatch({type:editing?"EDIT_EXPENSE":"ADD_EXPENSE",id:expense?.id,account,amount:numericAmount,category,description:desc.trim(),date});
    toast(editing?"Expense updated":`Logged ${fmt(numericAmount)} · ${category}`);
    onClose();
  };
  const label={fontSize:12.5,color:t.textMuted,fontWeight:500,marginBottom:6};
  return <ModalShell onClose={onClose} label={editing?"Edit expense":"Add expense"}>
    <div style={{fontWeight:700,fontSize:16,color:t.text,marginBottom:14,fontFamily:FONT_DISPLAY}}>{editing?"Edit expense":"Add expense"}</div>
    {recent.length>0&&<div style={{marginBottom:14}}>
      <div style={label}>Repeat a recent one</div>
      <div style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:2}}>
        {recent.map(e=><Chip key={e.id} selected={false} onClick={()=>{setAmount(String(e.amount));setCategory(e.category);setDesc(e.description||"");}}>
          {e.description||e.category} · {fmt(e.amount)}</Chip>)}
      </div>
    </div>}
    <Inp id="expense-amount" label="Amount (₱)" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} placeholder="0"
      onChange={e=>setAmount(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")handleSave();}}
      error={attempted&&!(numericAmount>0)?"Enter an amount greater than ₱0.":undefined}/>
    <div style={{marginTop:12}}>
      <div style={label}>Category</div>
      <div role="radiogroup" aria-label="Category" style={{display:"flex",flexWrap:"wrap",gap:8}}>
        {[...EXPENSE_CATEGORIES,...(expense?.category&&!EXPENSE_CATEGORIES.includes(expense.category)?[expense.category]:[])].map(c=><Chip key={c} selected={category===c} onClick={()=>setCategory(c)}>{c}</Chip>)}
      </div>
      {attempted&&!category&&<div style={{color:t.negative,fontSize:11.5,marginTop:6}}>Pick a category.</div>}
    </div>
    <div style={{display:"flex",gap:10,marginTop:12}}>
      <div style={{flex:1,minWidth:0}}><Inp label="Note (optional)" value={desc} onChange={e=>setDesc(e.target.value)} placeholder="e.g. Jeepney, lunch"/></div>
      <div style={{flex:1,minWidth:0}}><Inp label="Date" type="date" max={localISODate()} value={date} onChange={e=>setDate(e.target.value)}/></div>
    </div>
    <div style={{...label,marginTop:12}}>Pay from</div>
    <Segmented ariaLabel="Pay from" value={account} onChange={v=>{setAccount(v);if(!editing)setLastAccount(v);}} options={[["bank","Business Bank",Wallet],["cash","Cash",Banknote]]}/>
    <div style={{marginTop:16,display:"flex",gap:8}}><Btn variant="danger" icon={Minus} onClick={handleSave} style={{flex:1}}>{editing?"Save changes":numericAmount>0?`Log ${fmt(numericAmount)}`:"Log expense"}</Btn><Btn variant="ghost" onClick={onClose}>Cancel</Btn></div>
  </ModalShell>;
}
