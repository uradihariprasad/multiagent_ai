/**
 * Curated subset of the NSE F&O universe.
 *
 * Upstox instrument keys follow the format:
 *   NSE_EQ|INE<...>            (equity)
 *   NSE_FO|<symbol>            (F&O contract — used for option chain)
 *
 * For v1, equity keys are used for quotes; option chain keys are derived.
 * In production you would fetch the full instrument master from Upstox at
 * startup; for v1 a static curated list keeps the system lean.
 */
export interface FoSymbol {
  /** Upstox instrument_key for the equity (for /market-quote/quotes). */
  equityKey: string;
  /** Upstox instrument_key for the F&O underlying (for /option/chain). */
  foKey: string;
  symbol: string;
  sector: 'Bank' | 'IT' | 'Auto' | 'Pharma' | 'Metal' | 'Energy' | 'FMCG' | 'Infra' | 'Index' | 'Other';
  strikeStep: number; // typical option strike step
}

export const FO_UNIVERSE: FoSymbol[] = [
  // Indices
  { equityKey: 'NSE_INDEX|Nifty 50', foKey: 'NSE_INDEX|Nifty 50', symbol: 'NIFTY', sector: 'Index', strikeStep: 50 },
  { equityKey: 'NSE_INDEX|Nifty Bank', foKey: 'NSE_INDEX|Nifty Bank', symbol: 'BANKNIFTY', sector: 'Index', strikeStep: 100 },
  { equityKey: 'NSE_INDEX|Nifty Fin Service', foKey: 'NSE_INDEX|Nifty Fin Service', symbol: 'FINNIFTY', sector: 'Index', strikeStep: 50 },
  // Heavyweights
  { equityKey: 'NSE_EQ|INE002A01018', foKey: 'NSE_EQ|INE002A01018', symbol: 'RELIANCE', sector: 'Energy', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE467B01029', foKey: 'NSE_EQ|INE467B01029', symbol: 'TCS', sector: 'IT', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE009A01021', foKey: 'NSE_EQ|INE009A01021', symbol: 'INFY', sector: 'IT', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE040A01034', foKey: 'NSE_EQ|INE040A01034', symbol: 'HDFCBANK', sector: 'Bank', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE090A01021', foKey: 'NSE_EQ|INE090A01021', symbol: 'ICICIBANK', sector: 'Bank', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE237A01028', foKey: 'NSE_EQ|INE237A01028', symbol: 'KOTAKBANK', sector: 'Bank', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE062A01020', foKey: 'NSE_EQ|INE062A01020', symbol: 'SBIN', sector: 'Bank', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE154A01025', foKey: 'NSE_EQ|INE154A01025', symbol: 'ITC', sector: 'FMCG', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE029A01011', foKey: 'NSE_EQ|INE029A01011', symbol: 'BHARTIARTL', sector: 'Other', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE081A01020', foKey: 'NSE_EQ|INE081A01020', symbol: 'HDFCLIFE', sector: 'Other', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE018A01030', foKey: 'NSE_EQ|INE018A01030', symbol: 'LT', sector: 'Infra', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE245A01021', foKey: 'NSE_EQ|INE245A01021', symbol: 'TATACONSUM', sector: 'FMCG', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE397D01024', foKey: 'NSE_EQ|INE397D01024', symbol: 'BHEL', sector: 'Infra', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE585B01010', foKey: 'NSE_EQ|INE585B01010', symbol: 'SBILIFE', sector: 'Other', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE066A01021', foKey: 'NSE_EQ|INE066A01021', symbol: 'EICHERMOT', sector: 'Auto', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE155A01022', foKey: 'NSE_EQ|INE155A01022', symbol: 'TATAMOTORS', sector: 'Auto', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE547C01022', foKey: 'NSE_EQ|INE547C01022', symbol: 'ONGC', sector: 'Energy', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE213A01029', foKey: 'NSE_EQ|INE213A01029', symbol: 'NTPC', sector: 'Energy', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE129A01019', foKey: 'NSE_EQ|INE129A01019', symbol: 'GAIL', sector: 'Energy', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE486A01021', foKey: 'NSE_EQ|INE486A01021', symbol: 'CIPLA', sector: 'Pharma', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE089A01023', foKey: 'NSE_EQ|INE089A01023', symbol: 'DRREDDY', sector: 'Pharma', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE101A01026', foKey: 'NSE_EQ|INE101A01026', symbol: 'HINDALCO', sector: 'Metal', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE038A01020', foKey: 'NSE_EQ|INE038A01020', symbol: 'TATASTEEL', sector: 'Metal', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE205A01025', foKey: 'NSE_EQ|INE205A01025', symbol: 'VEDL', sector: 'Metal', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE001A01023', foKey: 'NSE_EQ|INE001A01023', symbol: 'MARUTI', sector: 'Auto', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE192A01025', foKey: 'NSE_EQ|INE192A01025', symbol: 'TITAN', sector: 'Other', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE296A01024', foKey: 'NSE_EQ|INE296A01024', symbol: 'BAJFINANCE', sector: 'Bank', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE118A01012', foKey: 'NSE_EQ|INE118A01012', symbol: 'BAJAJFINSV', sector: 'Bank', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE917I01010', foKey: 'NSE_EQ|INE917I01010', symbol: 'BAJAJ-AUTO', sector: 'Auto', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE059A01026', foKey: 'NSE_EQ|INE059A01026', symbol: 'CIPLA-OLD', sector: 'Pharma', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE280A01028', foKey: 'NSE_EQ|INE280A01028', symbol: 'TATAPOWER', sector: 'Energy', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE134E01011', foKey: 'NSE_EQ|INE134E01011', symbol: 'PFC', sector: 'Other', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE752E01010', foKey: 'NSE_EQ|INE752E01010', symbol: 'POWERGRID', sector: 'Energy', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE271C01025', foKey: 'NSE_EQ|INE271C01025', symbol: 'ADANIENT', sector: 'Other', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE423A01024', foKey: 'NSE_EQ|INE423A01024', symbol: 'ADANIPORTS', sector: 'Infra', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE646L01027', foKey: 'NSE_EQ|INE646L01027', symbol: 'JSWSTEEL', sector: 'Metal', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE095A01012', foKey: 'NSE_EQ|INE095A01012', symbol: 'INDUSINDBK', sector: 'Bank', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE522F01014', foKey: 'NSE_EQ|INE522F01014', symbol: 'COALINDIA', sector: 'Energy', strikeStep: 2 },
  { equityKey: 'NSE_EQ|INE123W01016', foKey: 'NSE_EQ|INE123W01016', symbol: 'SBICARD', sector: 'Bank', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE377Y01014', foKey: 'NSE_EQ|INE377Y01014', symbol: 'HDFCAMC', sector: 'Other', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE255A01020', foKey: 'NSE_EQ|INE255A01020', symbol: 'ASIANPAINT', sector: 'Other', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE361B01024', foKey: 'NSE_EQ|INE361B01024', symbol: 'DIVISLAB', sector: 'Pharma', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE726A01037', foKey: 'NSE_EQ|INE726A01037', symbol: 'APOLLOHOSP', sector: 'Pharma', strikeStep: 10 },
  { equityKey: 'NSE_EQ|INE176B01034', foKey: 'NSE_EQ|INE176B01034', symbol: 'HCLTECH', sector: 'IT', strikeStep: 5 },
  { equityKey: 'NSE_EQ|INE596F01018', foKey: 'NSE_EQ|INE596F01018', symbol: 'MUTHOOTFIN', sector: 'Other', strikeStep: 5 },
];

export const SECTOR_BENCHMARKS: Record<FoSymbol['sector'], string> = {
  Bank: 'NIFTY',
  IT: 'NIFTY',
  Auto: 'NIFTY',
  Pharma: 'NIFTY',
  Metal: 'NIFTY',
  Energy: 'NIFTY',
  FMCG: 'NIFTY',
  Infra: 'NIFTY',
  Other: 'NIFTY',
  Index: 'NIFTY',
};
