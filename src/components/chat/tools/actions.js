import { cbUid, cbToday, cbFmt } from "../utils.js";
import { normalizeAccount, accountLabel } from "../../../data/model.js";


export async function handleActionsTool(toolName, toolInput, ctx) {
  const { liveState, dispatch, setTab, setFormData, toast, pendingImageRef, uploadImageToPocketBase, messages } = ctx;
  switch (toolName) {
          case 'sell_item': {
            const { itemName, salePrice, buyerName } = toolInput;
            const q = (itemName || '').toLowerCase();
            const part = liveState.parts.find(p => p.status === 'available' && p.name.toLowerCase().includes(q));
            if (part) {
              const profit = salePrice - part.allocatedCost;
              const sale = { id: cbUid(), partId: part.id, name: part.name, cost: part.allocatedCost, salePrice, profit, buyerName: buyerName || '', date: cbToday() };
              dispatch({ type: 'SELL', mode: 'part', id: part.id, sale });
              toast?.(`${part.name} sold for ${cbFmt(salePrice)} ✓`, 'success');
              return `Sold "${part.name}" for ${cbFmt(salePrice)} — profit ${cbFmt(profit)}.`;
            }
            const build = liveState.builds.find(b => !b.dissolved && !b.sold && b.name.toLowerCase().includes(q));
            if (build) {
              const buildParts = liveState.parts.filter(p => build.partIds.includes(p.id));
              const cost = buildParts.reduce((s, p) => s + p.allocatedCost, 0);
              const profit = salePrice - cost;
              // Snapshot components now — this is what keeps the Parts Breakdown working even if
              // the build record itself gets deleted later (Postgres nulls sales.build_id via
              // ON DELETE SET NULL when that happens, independent of anything in this app).
              const buildPartsSnapshot = buildParts.map(p => ({ id: p.id, name: p.name, category: p.category, allocatedCost: p.allocatedCost, marketValue: p.marketValue, photoUrl: p.photoUrl }));
              const sale = { id: cbUid(), buildId: build.id, name: build.name, cost, salePrice, profit, buyerName: buyerName || '', date: cbToday(), buildPartsSnapshot };
              dispatch({ type: 'SELL', mode: 'build', id: build.id, sale });
              toast?.(`${build.name} sold for ${cbFmt(salePrice)} ✓`, 'success');
              return `Sold build "${build.name}" for ${cbFmt(salePrice)} — profit ${cbFmt(profit)}.`;
            }
            return `Couldn't find an available item or active build matching "${itemName}". Try query_pocketbase_inventory to see what's actually in stock.`;
          }


          case 'mark_item_defective': {
            const { itemName, reason } = toolInput;
            const q = (itemName || '').toLowerCase();
            const part = liveState.parts.find(p => (p.status === 'available' || p.status === 'in_build') && p.name.toLowerCase().includes(q));
            if (!part) return `Couldn't find an item matching "${itemName}" that isn't already sold or defective.`;
            dispatch({ type: 'MARK_DEFECTIVE', id: part.id, reason: reason || '' });
            toast?.(`${part.name} marked defective ✓`, 'warn');
            return `Marked "${part.name}" as defective — recorded a loss of ${cbFmt(part.allocatedCost)}.`;
          }


          case 'add_income': {
            const { amount, description, wallet, account } = toolInput;
            const num = Number(amount);
            if (!Number.isFinite(num) || num <= 0) return 'Missing or invalid amount — ask the user how much.';
            const acc = normalizeAccount(account || wallet);
            const label = accountLabel(acc);
            dispatch({ type: 'ADD_INCOME', amount: num, description: description || 'Income', wallet: 'business', account: acc });
            toast?.(`+${cbFmt(num)} added to ${label} ✓`, 'success');
            return `Logged ${cbFmt(num)} income to ${label} for "${description || 'income'}". Balance updated.`;
          }


          case 'log_expense': {
            const { amount, description, wallet, account, category } = toolInput;
            const num = Number(amount);
            if (!Number.isFinite(num) || num <= 0) return 'Missing or invalid amount — ask the user how much.';
            const acc = normalizeAccount(account || wallet);
            const label = accountLabel(acc);
            dispatch({ type: 'ADD_EXPENSE', expenseType: 'business', amount: num, description: description || 'Expense', wallet: 'business', account: acc, category: category || '' });
            toast?.(`-${cbFmt(num)} logged from ${label} ✓`, 'warn');
            return `Logged a ${cbFmt(num)} expense from ${label} for "${description || 'expense'}". Balance updated.`;
          }


          case 'transfer_funds': {
            const { amount, direction } = toolInput;
            const num = Number(amount);
            if (!Number.isFinite(num) || num <= 0) return 'Missing or invalid amount — ask the user how much.';
            const rawDir = String(direction || '').trim().toLowerCase();
            const safeDirection = (rawDir === 'cash_to_bank' || rawDir === 'to_business' || rawDir === 'to_bank')
              ? 'cash_to_bank'
              : (rawDir === 'bank_to_cash' || rawDir === 'to_personal' || rawDir === 'to_cash')
                ? 'bank_to_cash'
                : null;
            if (!safeDirection) return 'Invalid transfer direction — use "bank_to_cash" or "cash_to_bank".';
            dispatch({ type: 'TRANSFER_FUNDS', amount: num, direction: safeDirection });
            toast?.(`Transferred ${cbFmt(num)} ✓`, 'success');
            return `Transferred ${cbFmt(num)} ${safeDirection === 'bank_to_cash' ? 'from Business Bank to Cash on Hand' : 'from Cash on Hand to Business Bank'}.`;
          }


          case 'query_wallet_balances': {
            const businessBank = Number(liveState.businessCash || 0);
            const cashOnHand = Number(liveState.cashOnHand || 0);
            return JSON.stringify({
              businessBank,
              cashOnHand,
              totalLiquid: businessBank + cashOnHand,
            });
          }


          case 'find_builds': {
            const q = (toolInput.query || '').toLowerCase();
            const matches = (liveState.builds || [])
              .filter(b => !b.dissolved && !b.sold)
              .filter(b => b.name.toLowerCase().includes(q))
              .slice(0, 10)
              .map(b => ({
                buildId: b.id,
                name: b.name,
                currentParts: liveState.parts.filter(p => b.partIds.includes(p.id)).map(p => p.name),
              }));
            if (!matches.length) return `No active builds found matching "${toolInput.query}".`;
            return JSON.stringify(matches);
          }


          case 'modify_build': {
            const { buildId, addPartNames = [], removePartNames = [] } = toolInput;
            const build = (liveState.builds || []).find(b => b.id === buildId && !b.dissolved && !b.sold);
            if (!build) return `No active build found with buildId "${buildId}". Call find_builds again to get the correct ID.`;

            const notes = [];
            const addPartIds = [];
            for (const name of addPartNames) {
              const q = name.toLowerCase();
              const candidates = liveState.parts.filter(p => p.status === 'available' && p.name.toLowerCase().includes(q));
              if (candidates.length === 0) { notes.push(`couldn't find an available part matching "${name}"`); continue; }
              if (candidates.length > 1) { notes.push(`"${name}" matched ${candidates.length} available parts — be more specific`); continue; }
              addPartIds.push(candidates[0].id);
            }

            const buildParts = liveState.parts.filter(p => build.partIds.includes(p.id));
            const removePartIds = [];
            for (const name of removePartNames) {
              const q = name.toLowerCase();
              const candidates = buildParts.filter(p => p.name.toLowerCase().includes(q));
              if (candidates.length === 0) { notes.push(`couldn't find "${name}" currently in this build`); continue; }
              if (candidates.length > 1) { notes.push(`"${name}" matched ${candidates.length} parts in this build — be more specific`); continue; }
              removePartIds.push(candidates[0].id);
            }

            if (addPartIds.length === 0 && removePartIds.length === 0) {
              return `Nothing to change — ${notes.join('; ') || 'no valid part names were given'}.`;
            }

            dispatch({ type: 'EDIT_BUILD_PARTS', buildId, addPartIds, removePartIds });
            const bits = [];
            if (addPartIds.length) bits.push(`added ${addPartIds.length}`);
            if (removePartIds.length) bits.push(`removed ${removePartIds.length}`);
            toast?.(`"${build.name}" updated — ${bits.join(', ')} ✓`, 'success');
            let result = `Updated "${build.name}" — ${bits.join(', ')}.`;
            if (notes.length) result += ` Note: ${notes.join('; ')}.`;
            return result;
          }

    default: return undefined;
  }
}
