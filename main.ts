import { runBars, type OrderInput } from "./vendor/makefun-bars.ts";

const HISTORY_SIZE = 60;
const BUY_NOTIONAL = 500_000_000n;
const MAX_SLIPPAGE_BPS = 10_000;
const stocks = new Map<string, { closes: bigint[]; entryPrice?: bigint }>([
  ["NVDAX", { closes: [] }],
  ["TSLAX", { closes: [] }],
]);

await runBars({
  onBatch(state, batch) {
    const orders: OrderInput[] = [];
    let availableCash = state.cash;

    for (const bar of batch.bars) {
      const stock = stocks.get(bar.symbol);
      if (stock === undefined) continue;

      const close = BigInt(bar.c);
      stock.closes.push(close);
      if (stock.closes.length > HISTORY_SIZE) stock.closes.shift();

      const scaledClose = close * 10_000n;
      const qty = state.positions.get(bar.symbol)?.qty ?? 0n;
      if (qty > 0n) {
        const entry = stock.entryPrice;
        if (entry !== undefined && (scaledClose >= entry * 10_100n || scaledClose <= entry * 9_850n)) {
          orders.push({ side: "sell", symbol: bar.symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        }
        continue;
      }

      delete stock.entryPrice;
      if (state.warmingUp || stock.closes.length < HISTORY_SIZE) continue;

      const high = stock.closes.reduce((highest, price) => price > highest ? price : highest, close);
      if (scaledClose > high * 9_850n) continue;

      const notional = BUY_NOTIONAL > availableCash ? availableCash : BUY_NOTIONAL;
      if (notional === 0n) continue;

      orders.push({ side: "buy", symbol: bar.symbol, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS });
      availableCash -= notional;
      stock.entryPrice = close;
    }

    return orders;
  },
});
