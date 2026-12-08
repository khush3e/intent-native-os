"use client";

import React from "react";
import { Check, Columns3, Search, Server, ShieldCheck } from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace-store";

export function CatalogView() {
  const {
    runtimeState,
    setCatalogSearch,
    setCatalogCategory,
    toggleCompareProduct,
    setComparisonMatrixVisible,
  } = useWorkspaceStore();

  const {
    products,
    searchQuery,
    categoryFilter,
    maxPriceUsd,
    sortBy,
    selectedCompareIds,
    comparisonMatrixVisible,
  } = runtimeState.catalog;

  const visibleProducts = products.filter((p) => {
    if (
      categoryFilter !== "All" &&
      !p.category.toLowerCase().includes(categoryFilter.toLowerCase())
    ) {
      return false;
    }
    if (maxPriceUsd !== null && p.monthlyPriceUsd > maxPriceUsd) {
      return false;
    }
    if (
      searchQuery &&
      !`${p.name} ${p.vendor} ${p.sku} ${p.summary}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const comparedProducts = products.filter((p) =>
    selectedCompareIds.includes(p.id)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            Enterprise Infrastructure & SaaS Catalog
          </h2>
          <p className="text-xs text-zinc-400">
            Filter manually or use an intent like{" "}
            <span className="text-indigo-300">
              &ldquo;Compare top 3 cloud storage plans under $500 by SLA&rdquo;
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {maxPriceUsd !== null && (
            <span className="rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-xs text-indigo-200">
              Budget ≤ ${maxPriceUsd}/mo
            </span>
          )}
          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300">
            Sort: {sortBy.toUpperCase()}
          </span>
          {selectedCompareIds.length >= 2 && (
            <button
              type="button"
              onClick={() => setComparisonMatrixVisible(!comparisonMatrixVisible)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Columns3 className="h-3.5 w-3.5" />
              <span>
                {comparisonMatrixVisible ? "Hide Matrix" : "Compare"} (
                {selectedCompareIds.length})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setCatalogSearch(e.target.value)}
            placeholder="Search SKU, vendor, or capability..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        {["All", "Cloud Storage", "Payment Infra", "Analytics"].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatalogCategory(cat)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              categoryFilter === cat
                ? "border-indigo-500 bg-indigo-500/15 text-indigo-200"
                : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Live Comparison Matrix */}
      {comparisonMatrixVisible && comparedProducts.length >= 2 && (
        <section
          aria-label="Product Comparison Matrix"
          className="overflow-hidden rounded-xl border border-indigo-500/40 bg-zinc-900/90 shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 bg-indigo-500/10 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Columns3 className="h-4 w-4 text-indigo-400" />
              <h3 className="text-xs font-semibold tracking-wide text-indigo-200 uppercase">
                Side-by-Side Comparison Matrix ({comparedProducts.length} Selected)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setComparisonMatrixVisible(false)}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              Collapse
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Attribute
                  </th>
                  {comparedProducts.map((p) => (
                    <th scope="col" key={p.id} className="px-4 py-2.5 font-semibold text-zinc-100">
                      <div>{p.name}</div>
                      <div className="font-mono text-[10px] font-normal text-zinc-400">
                        {p.sku} · {p.vendor}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80 tabular-nums">
                <tr>
                  <td className="px-4 py-2.5 text-zinc-400">Monthly Price</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-4 py-2.5 font-semibold text-emerald-300">
                      ${p.monthlyPriceUsd}/mo
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-zinc-400">Guaranteed SLA</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-4 py-2.5 font-medium text-zinc-100">
                      {p.slaPercent}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-zinc-400">Egress Cost</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-4 py-2.5 text-zinc-200">
                      ${p.egressPerGbUsd.toFixed(3)} / GB
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-zinc-400">Max Throughput</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-4 py-2.5 text-zinc-200">
                      {p.maxThroughputGbps} Gbps
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-zinc-400">Regions</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-4 py-2.5 text-zinc-200">
                      {p.regionCount} global regions
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-zinc-400">Compliance</td>
                  {comparedProducts.map((p) => (
                    <td key={p.id} className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {p.compliance.map((c) => (
                          <span
                            key={c}
                            className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Product Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleProducts.map((product) => {
          const isSelected = selectedCompareIds.includes(product.id);
          return (
            <article
              key={product.id}
              className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                isSelected
                  ? "border-indigo-500/60 bg-indigo-500/5"
                  : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {product.sku}
                    </span>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      {product.name}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {product.vendor} · {product.category}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-sm font-bold text-emerald-300">
                      ${product.monthlyPriceUsd}
                    </div>
                    <div className="text-[10px] text-zinc-500">/month</div>
                  </div>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">
                  {product.summary}
                </p>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2 text-center text-[11px] tabular-nums">
                  <div>
                    <div className="text-zinc-500">SLA</div>
                    <div className="font-semibold text-zinc-200">
                      {product.slaPercent}%
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500">Egress</div>
                    <div className="font-semibold text-zinc-200">
                      ${product.egressPerGbUsd}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500">Speed</div>
                    <div className="font-semibold text-zinc-200">
                      {product.maxThroughputGbps}G
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-3">
                <div className="flex items-center gap-1 text-[11px] text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{product.compliance.slice(0, 2).join(", ")}</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCompareProduct(product.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "bg-indigo-600 text-white"
                      : "border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                  }`}
                >
                  {isSelected ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Selected</span>
                    </>
                  ) : (
                    <>
                      <Server className="h-3 w-3" />
                      <span>Compare</span>
                    </>
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
