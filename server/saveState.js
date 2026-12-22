const { supabase } = require("./config");
const { defaultState, normalizeDate, toCurrencyNumber, mapBundleRow, mapPartRow, mapBuildRow, mapSaleRow, mapExpenseRow, mapTransactionRow, mapQuickNoteRow, mapCategoryRow } = require("./stateMappers");

async function saveStateToSupabase(state, { intent } = {}) {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const rows = state || defaultState;
  const financialTableIntents = {
    sales: ["CLEAR_ALL_DATA", "RESTORE_BACKUP"],
    expenses: ["CLEAR_ALL_DATA", "RESTORE_BACKUP", "DELETE_EXPENSE"],
    transactions: ["CLEAR_ALL_DATA", "RESTORE_BACKUP", "DELETE_EXPENSE"],
  };
  const readFinancialIds = async (table) => {
    let ids = [];
    let expectedCount;
    do {
      const { count, data, error } = await supabase
        .from(table)
        .select("id", { count: "exact" })
        .range(ids.length, ids.length + 999);
      if (error) {
        throw new Error(`Could not verify existing ${table} before save: ${error.message}`);
      }
      if (!Number.isInteger(count) || !Array.isArray(data)) {
        throw new Error(`Could not verify existing ${table} before save: row IDs unavailable.`);
      }
      if (expectedCount !== undefined && count !== expectedCount) {
        throw new Error(`Could not verify existing ${table} before save: row count changed.`);
      }
      expectedCount = count;
      if (data.length === 0 && ids.length < expectedCount) {
        throw new Error(`Could not verify existing ${table} before save: incomplete row list.`);
      }
      ids = ids.concat(data.map(({ id }) => id));
    } while (ids.length < expectedCount);
    return ids;
  };
  await Promise.all(
    Object.entries(financialTableIntents).map(async ([table, allowedIntents]) => {
      const existingIds = await readFinancialIds(table);
      const incomingRows = Array.isArray(rows[table]) ? rows[table] : [];
      const incomingIds = new Set(incomingRows.map(({ id }) => String(id)));
      const missingCount = existingIds.filter((id) => !incomingIds.has(String(id))).length;
      const isExpenseDeletion = intent === "DELETE_EXPENSE" && allowedIntents.includes(intent);
      const canReduce = allowedIntents.includes(intent)
        && (!isExpenseDeletion || missingCount <= 1);
      if (missingCount > 0 && !canReduce) {
        const detail = existingIds.length > incomingRows.length ? "fewer rows" : "missing rows";
        throw new Error(`Refusing to overwrite existing ${table} with ${detail}.`);
      }
    })
  );

  const settingsRows = {
    id: 1,
    target_margin: toCurrencyNumber(
      rows.settings?.targetMargin ?? defaultState.settings.targetMargin
    ),

    // Both money balances are persisted separately.
    business_cash: toCurrencyNumber(
      rows.businessCash ?? defaultState.businessCash
    ),
    cash_on_hand: toCurrencyNumber(
      rows.cashOnHand ?? defaultState.cashOnHand
    ),
    personal_cash: toCurrencyNumber(
      rows.personalCash ?? defaultState.personalCash
    ),

    // Shared theme settings used by PC and phone.
    theme_mode: rows.themeMode === "light" ? "light" : "dark",
    active_theme_slot: Math.min(
      5,
      Math.max(1, Math.floor(Number(rows.activeThemeSlot) || 1))
    ),
    theme_palette_slots: {
      2: null,
      3: null,
      4: null,
      5: null,
      ...(rows.themePaletteSlots || {}),
    },

    outstanding_receivables: toCurrencyNumber(
      rows.outstandingReceivables
    ),
    total_debt: toCurrencyNumber(rows.totalDebt),
    net_worth_snapshots: rows.netWorthSnapshots || [],
    hidden_categories: rows.hiddenCategories || [],
  };

  // Save account balances and theme configuration first.
  const { error: settingsError } = await supabase
    .from("app_settings")
    .upsert(settingsRows, { onConflict: "id" });

  if (settingsError) {
    throw new Error(
      `Failed to save app settings, balances, or theme: ${settingsError.message}`
    );
  }

  const check = async (query, label) => {
    const { error } = await query;

    if (error) {
      throw new Error(`${label}: ${error.message}`);
    }
  };

  // If a newer column has not been added to the database yet (see the add_*.sql files), save the rows without
  // it rather than failing after the delete above, which would lose them.
  const insertWithOptionalColumns = async (table, tableRows, optionalColumns) => {
    const result = await supabase.from(table).insert(tableRows);
    if (result.error && optionalColumns.some((column) => (result.error.message || "").includes(column))) {
      return supabase.from(table).insert(tableRows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !optionalColumns.includes(key)))));
    }
    return result;
  };
  const insertExpenses = (expenseRows) => insertWithOptionalColumns("expenses", expenseRows, ["category"]);
  const insertSales = (saleRows) => insertWithOptionalColumns("sales", saleRows, ["return_kind", "return_cost", "returned_at"]);

  const checkBatch = async (operations) => {
    const results = await Promise.allSettled(
      operations.map(([query, label]) => check(query, label))
    );
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  };

  const bundlesRows = (rows.bundles || []).map((bundle) => ({
    id: bundle.id,
    name: bundle.name,
    purchase_price: toCurrencyNumber(bundle.purchasePrice),
    total_market: toCurrencyNumber(bundle.totalMarket),
    photo_url: bundle.photoUrl || null,
    photo_record_id: bundle.photoRecordId || null,
    created_at: normalizeDate(bundle.date || new Date()),
  }));

  const partsRows = (rows.parts || []).map((part) => ({
    id: part.id,
    bundle_id: part.bundleId || null,
    name: part.name,
    category: part.category || "Other",
    allocated_cost: toCurrencyNumber(part.allocatedCost),
    market_value: toCurrencyNumber(part.marketValue),
    source: part.source || null,
    status: part.status || "available",
    sold_to: part.soldTo || null,
    notes: part.notes || null,
    photo_url: part.photoUrl || null,
    photo_record_id: part.photoRecordId || null,
    created_at: normalizeDate(part.date || new Date()),
    domain: part.domain || "pc_part",
  }));

  const buildRows = (rows.builds || []).map((build) => ({
    id: build.id,
    name: build.name,
    photo_url: build.photoUrl || null,
    photo_record_id: build.photoRecordId || null,
    dissolved: Boolean(build.dissolved),
    sold: Boolean(build.sold),
    created_at: normalizeDate(build.date || new Date()),
  }));

  const buildPartsRows = [];

  for (const build of rows.builds || []) {
    for (const partId of build.partIds || []) {
      buildPartsRows.push({
        build_id: build.id,
        part_id: partId,
      });
    }
  }

  const salesRows = (rows.sales || []).map((sale) => ({
    id: sale.id,
    part_id: sale.partId || null,
    build_id: sale.buildId || null,
    name: sale.name,
    cost: toCurrencyNumber(sale.cost),
    sale_price: toCurrencyNumber(sale.salePrice),
    profit: toCurrencyNumber(sale.profit),
    buyer_name: sale.buyerName || null,
    write_off: Boolean(sale.writeOff),
    reason: sale.reason || null,
    returned: Boolean(sale.returned),
    return_reason: sale.returnReason || null,
    return_kind: sale.returnKind || null,
    return_cost: toCurrencyNumber(sale.returnCost),
    returned_at: sale.returnedAt ? normalizeDate(sale.returnedAt) : null,
    sale_date: normalizeDate(sale.date || new Date()),
    build_parts_snapshot:
      sale.buildPartsSnapshot?.length
        ? sale.buildPartsSnapshot
        : null,
    payment_account: sale.paymentAccount || sale.account || "bank",
  }));

  const expensesRows = (rows.expenses || []).map((expense) => ({
    id: expense.id,
    expense_type: expense.type || "business",
    wallet: expense.wallet || "business",
    account:
      expense.account ||
      (expense.wallet === "personal" ? null : "bank"),
    amount: toCurrencyNumber(expense.amount),
    description: expense.description || null,
    category: expense.category || null,
    expense_date: normalizeDate(expense.date || new Date()),
  }));

  const transactionsRows = (rows.transactions || []).map((transaction) => ({
    id: transaction.id,
    type: transaction.type || "EXPENSE",
    amount: toCurrencyNumber(transaction.amount),
    description: transaction.description || null,
    wallet: transaction.wallet || "business",
    account:
      transaction.account ||
      (transaction.wallet === "personal" ? null : "bank"),
    transfer_from:
      transaction.from || transaction.transferFrom || null,
    transfer_to:
      transaction.to || transaction.transferTo || null,
    transaction_date: normalizeDate(
      transaction.date || new Date()
    ),
  }));

  const quickNotesRows = (rows.quickNotes || []).map((note) => ({
    id: note.id,
    text: note.text || "",
    created_at: normalizeDate(note.date || new Date()),
  }));

  const categoriesRows = (rows.customCategories || [])
    .filter((category) => category && String(category.name || "").trim())
    .map((category) => {
      const name = String(category.name).trim().replace(/\s+/g, " ");
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      return {
        id: category.id || `cat_${slug || "custom"}`,
        name,
        domain: category.domain === "general" || category.domain === "general_asset" ? "general_asset" : "pc_part",
        created_at: normalizeDate(new Date()),
      };
    });

  const partHistoryRows = [];

  for (const part of rows.parts || []) {
    for (const item of part.history || []) {
      partHistoryRows.push({
        part_id: part.id,
        event: item.event || "",
        event_date: normalizeDate(item.date || new Date()),
      });
    }
  }

  // Keep the existing full-state write, but send independent deletes together.
  // Waiting for every result keeps the response and save indicator truthful.
  await checkBatch([
    [supabase.from("bundles").delete().not("id", "is", null), "Delete bundles failed"],
    [supabase.from("parts").delete().not("id", "is", null), "Delete parts failed"],
    [supabase.from("builds").delete().not("id", "is", null), "Delete builds failed"],
    [supabase.from("build_parts").delete().not("build_id", "is", null), "Delete build parts failed"],
    [supabase.from("sales").delete().not("id", "is", null), "Delete sales failed"],
    [supabase.from("expenses").delete().not("id", "is", null), "Delete expenses failed"],
    [supabase.from("transactions").delete().not("id", "is", null), "Delete transactions failed"],
    [supabase.from("quick_notes").delete().not("id", "is", null), "Delete quick notes failed"],
    [supabase.from("custom_categories").delete().not("id", "is", null), "Delete categories failed"],
    [supabase.from("part_history").delete().not("id", "is", null), "Delete part history failed"],
  ]);

  if (bundlesRows.length) {
    await check(supabase.from("bundles").insert(bundlesRows), "Save bundles failed");
  }

  // Parts can belong to bundles; build parts and sales refer to parts/builds.
  // Finish these parent rows before sending dependent rows.
  await checkBatch([
    ...(partsRows.length ? [[supabase.from("parts").insert(partsRows), "Save parts failed"]] : []),
    ...(buildRows.length ? [[supabase.from("builds").insert(buildRows), "Save builds failed"]] : []),
  ]);

  await checkBatch([
    ...(buildPartsRows.length ? [[supabase.from("build_parts").insert(buildPartsRows), "Save build parts failed"]] : []),
    ...(salesRows.length ? [[insertSales(salesRows), "Save sales failed"]] : []),
    ...(expensesRows.length ? [[insertExpenses(expensesRows), "Save expenses failed"]] : []),
    ...(transactionsRows.length ? [[supabase.from("transactions").insert(transactionsRows), "Save transactions failed"]] : []),
    ...(quickNotesRows.length ? [[supabase.from("quick_notes").insert(quickNotesRows), "Save notes failed"]] : []),
    ...(categoriesRows.length ? [[supabase.from("custom_categories").insert(categoriesRows), "Save categories failed"]] : []),
    ...(partHistoryRows.length ? [[supabase.from("part_history").insert(partHistoryRows), "Save part history failed"]] : []),
  ]);
}

module.exports = { saveStateToSupabase };
