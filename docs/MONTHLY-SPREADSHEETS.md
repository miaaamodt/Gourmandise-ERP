# Upload inventory and sales by month

## Inventory

1. Open **Inventory → Import inventory from Excel**.
2. Enter your name and choose the workbook.
3. Choose the actual month’s worksheet, such as **Oct 2026**. Do not choose **Example Oct 2026** unless you intend to import example data.
4. Check the **Inventory month**. Column A identifies products and column B supplies the inventory count. The heading **Inventory** is supported.
5. Review the rows. Fix rejected or unmatched products before confirming.
6. For historical counts, leave **Also update current on-hand inventory** unchecked. For a current physical count, check it if you want the upload to adjust current on-hand totals.
7. Confirm. Use **Inventory month** on the main Inventory page to view the saved month or current on-hand inventory.

Each month is saved separately. A repeat upload replaces listed products’ counts for that month, preserves omitted counts for that month, and keeps other months. Current inventory adjustments are recorded as transactions; uploading the same current count again does not add it twice. Historical-only imports do not change current transactions.

Sales & Forecast uses the inventory count saved for its selected sales month, when available. Products without a count for that month use current on-hand inventory. The current Move and Cycle Count workflows continue to affect live on-hand inventory.

## Sales history

1. Open **Sales & Forecast** and select the sales month.
2. Choose the Excel workbook under **Upload sales history**.
3. Select the worksheet for that month, such as **October**. Confirm the year and month in **Sales month**.
4. Column A identifies products; column B under **Quantity Sold** fills the first editable sales-quantity column in Sales & Forecast. The title and blank lines above the headings are supported.
5. Review any product names requiring a match. Choose the correct ERP product; that approved match is remembered for future Excel imports. Duplicate mappings must be resolved rather than silently combined.
6. Click **Save selected month’s sales**. Existing forecasting and weekly allocation calculations update from those saved quantities.

Blank sales cells are skipped. They do not replace saved sales with zero. To record no sales, enter an explicit **0**. An entirely blank quantity column cannot be saved. Total rows are ignored. Other months and omitted products remain unchanged. CSV uploads retain the existing Product/Quantity format and blank quantities are also skipped.

## Uploaded workbooks checked December 1, 2026

- **Gourmandise Inventory (1).xlsx → Oct 2026**: 142 matched products, column B is 100 for each product (14,200 entered quantities total). The separate Example and November tabs are not part of that October import.
- **Bakery Sales History Template (1).xlsx → October**: product names are present, but column B is blank on every product row. The Total row contains 0; it is not a product sale. A completed sales sheet is required before October sales can be imported.

No new SQL or database tables are needed. Monthly inventory is kept in the existing shared state under `inventoryMonths`; approved sales name matches are kept under `salesImportAliases`.
