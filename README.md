# Remainder Relay

**An offline ERC-20 allocation simulator with exact smallest-unit arithmetic.** Compare two budgets against identical weights, trace who gets the leftovers, and export a reproducible allocation ledger. No wallet or token transfer.

![Remainder Relay's sample comparison: raising the budget from 25 to 26 reduces Orbit and Signal from 3 base units to 2 each.](demo/one-unit-surprise.svg)

## Try it

1. Open [RemainderRelay.html](dist/RemainderRelay.html) on GitHub, choose **Download raw file**, then open the downloaded HTML in a modern browser. No install, account or network is needed.
2. The **one-unit surprise** demo starts with six synthetic recipients. Raise the budget from 25 to 26 and notice that **Orbit and Signal drop from 3 to 2** under **Largest remainder**. Choose either in the chart to inspect its floor, exact fraction and awarded unit.
3. Choose **Round down · keep leftover** to see a different policy: the same comparison leaves 3 base units unassigned in each scenario, and no recipient loses. The app never moves those units to another account.
4. Try the **six-decimal example** to see 24.000005 vs 24.000006; this is exactly one base unit apart. Use **Candidate = baseline + 1 base unit** to probe any other plan.
5. Replace the weights with your own aliases, then **Save plan** (editable JSON) or **Export audit CSV** (read-only comparison ledger).

## Inputs and output

- **Token symbol** is a label. Enter **decimals** yourself (0–255; the app does not check any contract). Use plain decimal notation for budgets, with no thousands separators or exponents. Precision mismatches and amounts beyond unsigned 256-bit range are rejected, not rounded.
- **Recipients**: paste one `id,weight` per line, optionally starting with that header. Up to 500 rows. IDs are 1–32 ASCII letters/digits/dots/dashes/underscores, start alphanumeric, and are unique case-insensitively. Use aliases, not wallet addresses. Weights are whole, unsigned integers; zeros are allowed if another weight is positive.
- **Audit CSV**: one row per ID, including the total weight (remainder denominator), both budgets, both floors and remainder numerators, extra-unit flags, base-unit and display amounts, and the exact change. The reserved `__unassigned__` row shows any retained units separately. Import exact numeric columns as **text** if your spreadsheet rounds long integers. This CSV is **not** a transfer manifest.
- **JSON plan**: preserves original input strings and rounding mode. Files are handled locally. Nothing is saved unless you download a plan.

## How the split works

For an integer budget **B**, recipient weight **w**, and total weight **W**, the exact base-unit quota is **B × w / W**. Integer division yields the floor; the remainder is **(B × w) mod W**. All allocation arithmetic uses `BigInt`, including intermediate products.

- **Largest remainder** gives one extra unit to each of the biggest remainders until the budget is fully allocated. Equal remainders use ascending lowercase ASCII IDs, not input order. A change in available units can move the cutoff and change which recipients round up (the **Alabama paradox**). This is not a bug and does not imply anyone lost a balance on-chain.
- **Round down** only allocates floors. The budget is conserved when the separately reported unassigned balance is included. Holding weights fixed, increasing the budget cannot reduce an individual floor.
- Chart lengths are rounded to 0.01% of the largest individual allocation across both budgets; exact values remain in the ledger. The chart shows up to eight recipients ordered by net change; the ledger and export include all rows.

Reference: [ERC-20 decimals and unsigned value types](https://eips.ethereum.org/EIPS/eip-20#decimals); [U.S. Census Bureau on the Hamilton/Vinton method](https://www.census.gov/about/history/historical-censuses-and-surveys/census-programs-surveys/decennial-census/methods.html); [Census paper on the Alabama paradox](https://www2.census.gov/about/history/historical-censuses-and-surveys/survey-census-history/decennial/fairness-in-apportionment-young.pdf#page=13). ERC-20 does not prescribe an allocation policy; these policies are local planning choices.

## Develop and verify

The production HTML has no runtime dependencies. Use Node.js 20+ for the deterministic build and tests:

```sh
npm run build
npm test
npm ci
npx playwright install chromium
npm run test:browser
```

The optional browser test uses an offline context for the app. See [verification notes](docs/verification.md) for coverage and limits.

**Planning only.** No live token or chain, prices, advice, signer, secrets, transaction construction or distribution.
