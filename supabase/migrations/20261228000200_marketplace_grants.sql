-- Supabase may grant more than the explicit marketplace grants on new tables.
revoke truncate, references, trigger on table
  public.market_profiles, public.market_lots, public.market_offers, public.market_purchases,
  public.market_collection_reports, public.market_payment_reports, public.market_history,
  public.market_disagreements from public, anon, authenticated;

-- Anonymous browsing needs only published lots, protected by the existing RLS policy.
revoke all on table public.market_profiles, public.market_offers, public.market_purchases,
  public.market_collection_reports, public.market_payment_reports, public.market_history,
  public.market_disagreements from public, anon;
revoke delete on table public.market_profiles from authenticated;
