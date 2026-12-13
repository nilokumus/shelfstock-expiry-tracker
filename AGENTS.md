<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Stock status/role rules live in src/lib/inventory.ts (pure, tested in src/test/inventory.test.ts) so UI and future backend share them.
- Blocking stock, expiry and shelf errors use src/lib/inventory-alerts.ts and the single root Sonner Toaster so they stay visible above dialogs regardless of scroll position; other validation remains unchanged.
- Products, prices, staff and roles live in Supabase (src/lib/warehouse.ts); roles in user_roles, prices in product_prices (Müdür-only RLS) so non-managers cannot read prices via the API; stock changes go through the adjust_stock RPC which enforces add/remove permissions. UI permissions mirror PERMISSIONS in src/lib/inventory.ts.
- Stock truth is batches (per shelf, with expiry); shelf_stocks and products.stock are derived by triggers, and every change writes stock_movements. Change stock only via adjust_stock/transfer_stock/start_/complete_inventory_count RPCs or product form edits (synced by trigger) so history stays complete. Products are archived (archived_at), not deleted, to keep history.
- Warehouse access lives in user_warehouses; user_warehouse_ids() (Müdür = all) scopes RLS on warehouses/shelves/batches/shelf_stocks and every stock RPC; the UI uses adjust_stock_in with the selected warehouse so stock shown is per warehouse.
