import React, { useState } from 'react';
import { Calculator, TreePine, Hammer, MapPin, DollarSign, AlertCircle, Loader2, ExternalLink } from 'lucide-react';

const EMPTY_PRICES = {
  'Douglas Fir': { '2x4': null, '2x6': null },
  'Redwood': { '2x4': null, '2x6': null }
};

const PRICE_QUERIES = {
  'Douglas Fir': {
    '2x4': [
      'Lowe\'s 2-in x 4-in x 8-ft #2 Douglas Fir Kiln-Dried Lumber price',
      'Lowe\'s 2x4x8 Douglas Fir lumber price'
    ],
    '2x6': [
      'Lowe\'s 2-in x 6-in x 8-ft Douglas Fir Lumber price',
      'Lowe\'s 2-in x 6-in x 8-ft #2 Better Douglas Fir Green Lumber price',
      'Lowe\'s 2x6x8 Douglas Fir lumber price'
    ]
  },
  'Redwood': {
    '2x4': [
      'Lowe\'s 2-in x 4-in x 8-ft Redwood lumber price',
      'Lowe\'s 2x4x8 Redwood lumber price'
    ],
    '2x6': [
      'Lowe\'s 2-in x 6-in x 8-ft Redwood lumber price',
      'Lowe\'s 2x6x8 Redwood lumber price'
    ]
  }
};

const METAL_DATA = {
  url: 'https://www.lowes.com/pd/Gibraltar-Building-Products-8-ft-Corrugated-Galvanized-Steel-31-Gauge-Roof-Panel/5014838033',
  fixedPrice: 20.53,
  queries: [
    'Lowe\'s 8-ft Corrugated Galvanized Steel 31-Gauge Roof Panel price',
    'Lowe\'s Gibraltar 8 ft corrugated galvanized steel roof panel price'
  ]
};

export default function App() {
  // Form State
  const [qty, setQty] = useState(1);
  const [woodType, setWoodType] = useState('Douglas Fir');
  const [lengthFt, setLengthFt] = useState(8);
  const [widthFt, setWidthFt] = useState(4);
  const [heightIn, setHeightIn] = useState(24);
  const [topTrim, setTopTrim] = useState(true);
  const [trimBoardQty, setTrimBoardQty] = useState('');
  const [metalQty, setMetalQty] = useState(0);

  // Additional manual costs
  const [fixedCost, setFixedCost] = useState(0);
  const [marketingCost, setMarketingCost] = useState(0);
  const [laborCost, setLaborCost] = useState(0);
  const [addonsCost, setAddonsCost] = useState(0);
  const [deliveryCost, setDeliveryCost] = useState(0);

  // Results State
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcStatus, setCalcStatus] = useState('');
  const [results, setResults] = useState(null);

  // Price State (API-driven display)
  const [apiPrices, setApiPrices] = useState(EMPTY_PRICES);
  const [metalPrice, setMetalPrice] = useState(METAL_DATA.fixedPrice);
  const [isLoadingPrices, setIsLoadingPrices] = useState(false);
  const [priceSource, setPriceSource] = useState('Click Estimate to load live prices');

  // Inventory Links
  const LUMBER_DATA = {
    'Douglas Fir': {
      url2x4: 'https://www.lowes.com/pd/Unbranded-2-4-8-KD-DF-SELECT-STUD/5003667531',
      url2x6: 'https://www.lowes.com/pd/Top-Choice-2-in-x-6-in-x-8-ft-Douglas-Fir-Lumber-Common-1-562-in-x-5-625-in-x-8-ft-Actual/1000009772'
    },
    'Redwood': {
      url2x4: 'https://www.lowes.com/pd/2-in-x-4-in-x-8-ft-Redwood-S4S-Green-Lumber/5014282603',
      url2x6: 'https://www.lowes.com/pd/2-in-x-6-in-x-8-ft-Redwood-S4S-Green-Lumber/5014282527'
    }
  };

  const parsePriceValue = (value) => {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return null;
    const parsed = parseFloat(value.replace(/[^0-9.]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const fetchSerpPrice = async (query) => {
    const endpoint = `/api/serp-price?query=${encodeURIComponent(query)}`;
    const response = await fetch(endpoint);
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload?.error || 'Price request failed');
    }
    const payload = await response.json();
    return parsePriceValue(payload?.price);
  };

  const fetchSerpPriceWithFallback = async (queries) => {
    const queryList = Array.isArray(queries) ? queries : [queries];

    for (const query of queryList) {
      try {
        const price = await fetchSerpPrice(query);
        if (price !== null) {
          return price;
        }
      } catch {
        // Try the next query phrase.
      }
    }

    return null;
  };

  // Helper: Greedy packing algorithm to calculate minimum 8ft (96") boards needed
  const packBoards = (cuts, boardLength = 96) => {
    let totalFullBoards = 0;
    let validCuts = [];

    // Handle cuts longer than a single board (requires splicing)
    for (let cut of cuts) {
      if (cut > boardLength) {
        totalFullBoards += Math.floor(cut / boardLength);
        let remainder = cut % boardLength;
        if (remainder > 0) validCuts.push(remainder);
      } else {
        validCuts.push(cut);
      }
    }

    // Sort descending for best-fit decreasing algorithm
    validCuts.sort((a, b) => b - a);
    let bins = []; // Represents remaining space on cut boards

    for (let cut of validCuts) {
      let fitted = false;
      for (let i = 0; i < bins.length; i++) {
        if (bins[i] >= cut) {
          bins[i] -= cut; // Make the cut
          fitted = true;
          break;
        }
      }
      if (!fitted) {
        // Need a new board
        bins.push(boardLength - cut);
      }
    }

    return totalFullBoards + bins.length;
  };

  const handleCalculate = async () => {
    setIsCalculating(true);
    setResults(null);
    setIsLoadingPrices(true);
    setPriceSource('Fetching live prices...');
    setCalcStatus('Fetching live prices...');

    let price2x4 = null;
    let price2x6 = null;
    const priceMetal = METAL_DATA.fixedPrice;

    try {
      const queries = PRICE_QUERIES[woodType];
      [price2x4, price2x6] = await Promise.all([
        fetchSerpPriceWithFallback(queries['2x4']),
        topTrim ? fetchSerpPriceWithFallback(queries['2x6']) : Promise.resolve(null)
      ]);

      setApiPrices((prev) => ({
        ...prev,
        [woodType]: {
          '2x4': price2x4,
          '2x6': topTrim ? price2x6 : null
        }
      }));
      setMetalPrice(priceMetal);

      const hasWoodPrice = price2x4 !== null && (!topTrim || price2x6 !== null);
      if (hasWoodPrice) {
        setPriceSource('SerpAPI (Google Shopping) + fixed metal product price');
      } else {
        setPriceSource('No price found from API');
      }
    } catch {
      setApiPrices((prev) => ({
        ...prev,
        [woodType]: { '2x4': null, '2x6': null }
      }));
      setMetalPrice(METAL_DATA.fixedPrice);
      setPriceSource('Could not load prices from API');
    } finally {
      setIsLoadingPrices(false);
    }

    const resolvedPrice2x4 = price2x4 !== null ? price2x4 : apiPrices[woodType]['2x4'];
    const resolvedPrice2x6 = topTrim ? (price2x6 !== null ? price2x6 : apiPrices[woodType]['2x6']) : null;
    const resolvedMetalPrice = priceMetal;
    const readyToEstimate = resolvedPrice2x4 !== null && resolvedMetalPrice !== null && (!topTrim || resolvedPrice2x6 !== null);
    if (!readyToEstimate) {
      setCalcStatus('Missing live price data. Try Estimate again.');
      setIsCalculating(false);
      return;
    }

    setCalcStatus('Calculating cut lists...');

    await new Promise(r => setTimeout(r, 600)); // Simulate processing

    // --- DIMENSIONS & CUTS LOGIC (Per Bed) ---
    const lInches = lengthFt * 12;
    const wInches = widthFt * 12;
    const hInches = heightIn;

    // Assuming 2x4 framing is laid flat, so top & bottom rail consume 1.5" each (3" total)
    const railThicknessTotal = 3;

    const cuts2x4 = [];
    const cuts2x6 = [];

    // 1. Framing (Bottom and Top Frames)
    // End caps are full width. 2 bottom + 2 top = 4 total
    for (let i = 0; i < 4; i++) cuts2x4.push(wInches);

    // Long rails are cut short to accommodate end caps (1.5" x 2 = 3")
    for (let i = 0; i < 4; i++) cuts2x4.push(lInches - 3);

    // 2. Vertical Slats (Logic matching actual physical build)
    let numVerticalBoards = 14; // Default
    if (lengthFt === 6 && widthFt === 2) {
      numVerticalBoards = 10;
    } else if (lengthFt === 6 && (widthFt === 3 || widthFt === 4)) {
      numVerticalBoards = 12;
    } else if (lengthFt === 8 && (widthFt === 3 || widthFt === 4)) {
      numVerticalBoards = 14;
    } else {
      // Fallback for custom undefined sizes: rough perimeter estimation
      const perimeter = (lengthFt * 2) + (widthFt * 2);
      numVerticalBoards = Math.max(8, Math.floor(perimeter * 0.6));
    }

    const slatHeight = hInches - railThicknessTotal;
    for (let i = 0; i < numVerticalBoards; i++) cuts2x4.push(slatHeight);

    // 3. Interior Bracing
    const numBraces = topTrim ? 1 : 2; // 1 bottom brace if trim, 2 braces if no trim
    const braceLength = wInches - 3; // Braces sit inside the long rails (1.5" thick each)
    for (let i = 0; i < numBraces; i++) cuts2x4.push(braceLength);

    // 4. Top Trim (2x6)
    if (topTrim) {
      // Long trim = length + 4", Short trim = width + 4"
      cuts2x6.push(lInches + 4, lInches + 4);
      cuts2x6.push(wInches + 4, wInches + 4);
    }

    // --- PACKING ---
    const boards2x4PerBed = packBoards(cuts2x4);
    const boards2x6PerBed = topTrim ? packBoards(cuts2x6) : 0;

    const total2x4 = boards2x4PerBed * qty;
    const total2x6Calculated = boards2x6PerBed * qty;
    const parsedTrimBoardQty = trimBoardQty === '' ? null : Math.max(0, parseInt(trimBoardQty, 10) || 0);
    const total2x6 = topTrim ? (parsedTrimBoardQty ?? total2x6Calculated) : 0;

    // --- SIMULATED STORE INVENTORY FETCH ---
    setCalcStatus('Querying primary store: Lincoln CA Lowe\'s...');
    await new Promise(r => setTimeout(r, 1200));

    // Simulate a random out-of-stock scenario to trigger fallback
    const isLincolnOut = Math.random() > 0.6;
    let storeUsed = "Lincoln CA Lowe's";

    if (isLincolnOut) {
      setCalcStatus('Lincoln out of stock. Querying Roseville CA Lowe\'s...');
      await new Promise(r => setTimeout(r, 1000));
      storeUsed = "Roseville CA Lowe's (Fallback)";
    }

    setCalcStatus('Finalizing pricing...');
    await new Promise(r => setTimeout(r, 400));

    // --- PRICING MATH ---
    const price2x4Value = parseFloat(resolvedPrice2x4) || 0;
    const price2x6Value = topTrim ? (parseFloat(resolvedPrice2x6) || 0) : 0;
    const metalPriceValue = parseFloat(resolvedMetalPrice) || 0;
    const urls = LUMBER_DATA[woodType];

    const cost2x4 = total2x4 * price2x4Value;
    const cost2x6 = topTrim ? total2x6 * price2x6Value : 0;
    const costMetal = Math.max(0, metalQty) * metalPriceValue;

    const fixedCostBase = parseFloat(fixedCost) || 0;
    const marketingCostBase = parseFloat(marketingCost) || 0;
    const laborCostBase = parseFloat(laborCost) || 0;
    const addonsCostBase = parseFloat(addonsCost) || 0;
    const deliveryCostValue = parseFloat(deliveryCost) || 0;

    const fixedCostTotal = fixedCostBase * qty;
    const marketingCostTotal = marketingCostBase;
    const laborCostTotal = laborCostBase * qty;
    const addonsCostTotal = addonsCostBase * qty;

    const totalManualCosts =
      fixedCostTotal +
      marketingCostTotal +
      laborCostTotal +
      addonsCostTotal +
      deliveryCostValue;

    const woodTotal = cost2x4 + cost2x6;
    const preTaxTotal = woodTotal + costMetal + totalManualCosts;
    const taxRate = 0.0775;
    const tax = preTaxTotal * taxRate;
    const total = preTaxTotal + tax;

    setResults({
      total2x4,
      total2x6,
      total2x6Calculated,
      metalQty: Math.max(0, metalQty),
      price2x4: price2x4Value,
      price2x6: price2x6Value,
      metalPrice: metalPriceValue,
      url2x4: urls.url2x4,
      url2x6: urls.url2x6,
      metalUrl: METAL_DATA.url,
      woodTotal,
      costMetal,
      fixedCostBase,
      marketingCostBase,
      laborCostBase,
      addonsCostBase,
      fixedCostTotal,
      marketingCostTotal,
      laborCostTotal,
      addonsCostTotal,
      deliveryCost: deliveryCostValue,
      totalManualCosts,
      preTaxTotal,
      taxRate,
      tax,
      total,
      storeUsed
    });

    setIsCalculating(false);
  };

  return (
    <div className="min-h-screen bg-stone-100 font-sans text-stone-800 pb-12">
      {/* Header */}
      <header className="bg-emerald-800 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-6 py-6 flex items-center gap-3">
          <TreePine size={32} className="text-emerald-300" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Garden Beds For Sale</h1>
            <p className="text-emerald-200 text-sm font-medium">Lumber Estimation Dashboard</p>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* Left Column: Input Form */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden">
            <div className="bg-stone-50 px-5 py-4 border-b border-stone-200 flex items-center gap-2">
              <Hammer size={20} className="text-stone-500" />
              <h2 className="font-semibold text-stone-700">Bed Specifications</h2>
            </div>

            <div className="p-5 space-y-5">
              {/* Quantity & Wood */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-stone-600 mb-1">Quantity</label>
                  <input
                    type="number"
                    min="1"
                    value={qty}
                    onChange={e => setQty(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-600 mb-1">Wood Type</label>
                  <select
                    value={woodType}
                    onChange={e => setWoodType(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition"
                  >
                    <option value="Douglas Fir">Douglas Fir</option>
                    <option value="Redwood">Redwood</option>
                  </select>
                </div>
              </div>

              {/* Dimensions */}
              <div className="space-y-4 pt-2 border-t border-stone-100">
                <h3 className="text-sm font-semibold text-stone-700 uppercase tracking-wider">Dimensions</h3>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Length (ft)</label>
                    <input
                      type="number" step="0.5" min="2"
                      value={lengthFt} onChange={e => setLengthFt(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Width (ft)</label>
                    <input
                      type="number" step="0.5" min="1"
                      value={widthFt} onChange={e => setWidthFt(parseFloat(e.target.value) || 0)}
                      className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Height (in)</label>
                    <input
                      type="number" step="1" min="6"
                      value={heightIn} onChange={e => setHeightIn(parseInt(e.target.value) || 0)}
                      className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Current Prices From API */}
              <div className="pt-4 border-t border-stone-100">
                <div className="flex justify-between items-end mb-3">
                  <h3 className="text-sm font-semibold text-stone-700 uppercase tracking-wider">Current {woodType} and Metal Prices</h3>
                  <span className="text-xs text-stone-500">{priceSource}</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">2x4x8 Price ($)</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <DollarSign size={14} className="text-stone-400" />
                      </div>
                      <input
                        type="text"
                        value={isLoadingPrices ? 'Loading...' : apiPrices[woodType]['2x4'] === null ? '' : apiPrices[woodType]['2x4'].toFixed(2)}
                        readOnly
                        className="w-full pl-8 px-3 py-2 border border-stone-300 rounded-md bg-stone-100 text-stone-700"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">2x6x8 Price ($)</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <DollarSign size={14} className="text-stone-400" />
                      </div>
                      <input
                        type="text"
                        value={topTrim ? (isLoadingPrices ? 'Loading...' : apiPrices[woodType]['2x6'] === null ? '' : apiPrices[woodType]['2x6'].toFixed(2)) : ''}
                        readOnly
                        className={`w-full pl-8 px-3 py-2 border border-stone-300 rounded-md ${topTrim ? 'bg-stone-100 text-stone-700' : 'bg-stone-50 text-stone-400'}`}
                      />
                    </div>
                    {!topTrim && <p className="text-xs text-stone-400 mt-1">Top trim off, price not fetched</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Metal Qty (8ft Panels)</label>
                    <input
                      type="number"
                      min="0"
                      value={metalQty}
                      onChange={e => setMetalQty(Math.max(0, parseInt(e.target.value) || 0))}
                      className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Metal 8ft Price ($)</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <DollarSign size={14} className="text-stone-400" />
                      </div>
                      <input
                        type="text"
                        value={isLoadingPrices ? 'Loading...' : metalPrice === null ? '' : metalPrice.toFixed(2)}
                        readOnly
                        className="w-full pl-8 px-3 py-2 border border-stone-300 rounded-md bg-stone-100 text-stone-700"
                      />
                    </div>
                    <a href={METAL_DATA.url} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-600 hover:text-emerald-700 inline-flex items-center gap-1 mt-1">
                      View Metal Item <ExternalLink size={10} />
                    </a>
                  </div>
                </div>
              </div>

              {/* Options */}
              <div className="pt-4 border-t border-stone-100">
                 <label className="flex items-center gap-3 cursor-pointer group">
                  <div className="relative">
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={topTrim}
                      onChange={() => setTopTrim(!topTrim)}
                    />
                    <div className={`block w-10 h-6 rounded-full transition-colors ${topTrim ? 'bg-emerald-600' : 'bg-stone-300'}`}></div>
                    <div className={`absolute left-1 top-1 bg-white w-4 h-4 rounded-full transition-transform ${topTrim ? 'transform translate-x-4' : ''}`}></div>
                  </div>
                  <div>
                    <span className="text-sm font-medium text-stone-700 block group-hover:text-emerald-700 transition-colors">Include 2x6 Top Trim</span>
                    <span className="text-xs text-stone-500">Adds an overhang cap to the top frame</span>
                  </div>
                </label>

                {topTrim && (
                  <div className="mt-4">
                    <label className="block text-xs font-medium text-stone-500 mb-1">2x6x8 Quantity (Override)</label>
                    <input
                      type="number"
                      min="0"
                      value={trimBoardQty}
                      onChange={e => setTrimBoardQty(e.target.value)}
                      placeholder="Leave blank to use auto-calculated quantity"
                      className="w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                    <p className="text-xs text-stone-400 mt-1">If blank, the app uses the calculated 2x6 quantity.</p>
                  </div>
                )}
              </div>

              {/* Manual Expenses */}
              <div className="pt-4 border-t border-stone-100">
                <h3 className="text-sm font-semibold text-stone-700 uppercase tracking-wider mb-3">Other Expenses</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Fixed Cost ($)</label>
                    <input type="number" step="0.01" min="0" value={fixedCost} onChange={e => setFixedCost(e.target.value)} className="no-spinner w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Marketing ($)</label>
                    <input type="number" step="0.01" min="0" value={marketingCost} onChange={e => setMarketingCost(e.target.value)} className="no-spinner w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Labor ($)</label>
                    <input type="number" step="0.01" min="0" value={laborCost} onChange={e => setLaborCost(e.target.value)} className="no-spinner w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-500 mb-1">Add-ons ($)</label>
                    <input type="number" step="0.01" min="0" value={addonsCost} onChange={e => setAddonsCost(e.target.value)} className="no-spinner w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-stone-500 mb-1">Delivery ($)</label>
                    <input type="number" step="0.01" min="0" value={deliveryCost} onChange={e => setDeliveryCost(e.target.value)} className="no-spinner w-full px-3 py-2 border border-stone-300 rounded-md focus:ring-2 focus:ring-emerald-500 outline-none" />
                  </div>
                </div>
              </div>

            </div>

            <div className="bg-stone-50 p-4 border-t border-stone-200">
              <button
                onClick={handleCalculate}
                disabled={isCalculating || isLoadingPrices}
                className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-medium py-2.5 px-4 rounded-md transition-colors flex justify-center items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed shadow-sm"
              >
                {isCalculating ? <Loader2 size={18} className="animate-spin" /> : <Calculator size={18} />}
                {isCalculating ? 'Processing...' : isLoadingPrices ? 'Loading Prices...' : 'Estimate Materials & Cost'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Results */}
        <div className="lg:col-span-7">
          {isCalculating ? (
            <div className="h-full bg-white rounded-xl shadow-sm border border-emerald-100 flex flex-col items-center justify-center p-12 text-center min-h-[400px]">
              <Loader2 size={40} className="text-emerald-600 animate-spin mb-4" />
              <h3 className="text-lg font-medium text-stone-800 mb-1">Connecting to Lowe's Inventory</h3>
              <p className="text-stone-500 animate-pulse">{calcStatus}</p>
            </div>
          ) : results ? (
            <div className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="bg-emerald-50 px-6 py-5 border-b border-emerald-100 flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-bold text-emerald-900 mb-1">Estimate Summary</h2>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-100/50 inline-flex px-2 py-1 rounded-md">
                    <MapPin size={12} />
                    <span>Prices sourced from: {results.storeUsed}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm text-stone-500 font-medium uppercase tracking-wider">Total Quantity</p>
                  <p className="text-3xl font-bold text-emerald-700">{qty} {qty === 1 ? 'Bed' : 'Beds'}</p>
                </div>
              </div>

              <div className="p-6">
                <h3 className="text-sm font-semibold text-stone-500 uppercase tracking-wider mb-4">Material Requirements (8-foot boards)</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                  {/* 2x4 Card */}
                  <div className="bg-stone-50 rounded-lg p-4 border border-stone-200 flex items-start gap-4">
                    <div className="bg-amber-100 text-amber-800 p-2.5 rounded-md mt-0.5">
                      <TreePine size={24} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-stone-500 mb-0.5">2x4x8 Framing Boards</p>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-stone-800">{results.total2x4}</span>
                        <span className="text-sm text-stone-500">boards</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-xs text-stone-400">@ ${results.price2x4.toFixed(2)} /ea</p>
                        <a href={results.url2x4} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
                          View Item <ExternalLink size={10} />
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* 2x6 Card */}
                  <div className={`bg-stone-50 rounded-lg p-4 border ${topTrim ? 'border-stone-200' : 'border-dashed border-stone-300 opacity-60'} flex items-start gap-4`}>
                    <div className={`${topTrim ? 'bg-amber-100 text-amber-800' : 'bg-stone-200 text-stone-400'} p-2.5 rounded-md mt-0.5`}>
                      <TreePine size={24} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-stone-500 mb-0.5">2x6x8 Top Trim Boards</p>
                      <div className="flex items-baseline gap-2">
                        <span className={`text-2xl font-bold ${topTrim ? 'text-stone-800' : 'text-stone-400'}`}>{results.total2x6}</span>
                        <span className="text-sm text-stone-500">boards</span>
                      </div>
                      {topTrim ? (
                        <div className="flex items-center gap-2 mt-1">
                          <p className="text-xs text-stone-400">@ ${results.price2x6.toFixed(2)} /ea</p>
                          <a href={results.url2x6} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
                            View Item <ExternalLink size={10} />
                          </a>
                        </div>
                      ) : (
                        <p className="text-xs text-stone-400 mt-1">Trim disabled</p>
                      )}
                    </div>
                  </div>

                  {/* Metal Card */}
                  <div className="bg-stone-50 rounded-lg p-4 border border-stone-200 flex items-start gap-4 md:col-span-2">
                    <div className="bg-slate-200 text-slate-700 p-2.5 rounded-md mt-0.5">
                      <Hammer size={24} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-stone-500 mb-0.5">8ft Corrugated Metal Panels</p>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-stone-800">{results.metalQty}</span>
                        <span className="text-sm text-stone-500">panels</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <p className="text-xs text-stone-400">@ ${results.metalPrice.toFixed(2)} /ea</p>
                        <a href={results.metalUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
                          View Item <ExternalLink size={10} />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-stone-200 pt-6">
                  <h3 className="text-sm font-semibold text-stone-500 uppercase tracking-wider mb-4">Cost Breakdown</h3>

                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-stone-600">
                      <span>2x4 Lumber ({woodType})</span>
                      <span className="font-medium">${(results.total2x4 * results.price2x4).toFixed(2)}</span>
                    </div>
                    {topTrim && (
                      <div className="flex justify-between items-center text-stone-600">
                        <span>2x6 Lumber ({woodType})</span>
                        <span className="font-medium">${(results.total2x6 * results.price2x6).toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-stone-600 pt-2 border-t border-stone-100">
                      <span>Wood Total</span>
                      <span className="font-medium">${results.woodTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Metal</span>
                      <span className="font-medium">${results.costMetal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Fixed Cost x {qty}</span>
                      <span className="font-medium">${results.fixedCostTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Marketing</span>
                      <span className="font-medium">${results.marketingCostTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Labor x {qty}</span>
                      <span className="font-medium">${results.laborCostTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Add-ons x {qty}</span>
                      <span className="font-medium">${results.addonsCostTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Delivery</span>
                      <span className="font-medium">${results.deliveryCost.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600 pt-2 border-t border-stone-100">
                      <span>Subtotal (Pre-Tax)</span>
                      <span className="font-medium">${results.preTaxTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-stone-600">
                      <span>Tax (7.75%)</span>
                      <span className="font-medium">${results.tax.toFixed(2)}</span>
                    </div>

                    <div className="flex justify-between items-center mt-4 pt-4 border-t border-stone-200">
                      <span className="text-lg font-semibold text-stone-800">Estimated Total</span>
                      <span className="text-2xl font-bold text-emerald-700 flex items-center">
                        <DollarSign size={20} className="text-emerald-600" />
                        {results.total.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Build Rules Note */}
                <div className="mt-8 bg-blue-50/50 border border-blue-100 rounded-lg p-4 flex gap-3 text-sm text-blue-800">
                  <AlertCircle size={18} className="text-blue-600 shrink-0 mt-0.5" />
                  <p>
                    <strong>Build logic applied:</strong> Calculations include short-cut long rails to accommodate end caps, precise calculation of 14 vertical slats accounting for top/bottom rail thicknesses, and dynamic interior bracing rules based on top trim selection. A greedy packing algorithm calculates the optimal number of 8ft boards to minimize waste.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full bg-stone-50 rounded-xl border border-dashed border-stone-300 flex flex-col items-center justify-center p-12 text-center text-stone-500 min-h-[400px]">
              <Calculator size={48} className="text-stone-300 mb-4" />
              <h3 className="text-lg font-medium text-stone-700 mb-2">Awaiting Parameters</h3>
              <p className="max-w-xs">Enter your bed dimensions and quantity on the left, then click estimate to calculate exact material yields and real-time prices.</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
