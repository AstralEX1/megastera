import { useQuery } from '@tanstack/react-query';
import type { Address } from 'viem';
import { BACKEND_API_BASE_URL } from '@/lib/backendApi';
import { fetchSeasonTwoLeaderboard, fetchSeasonTwoWallet } from '@/lib/starApi';

/** Season 2 standing (minerals, rate, Season 1 / NFT bonus); data is null while stars are off. */
export function useSeasonTwoWallet(address: Address | undefined) {
  return useQuery({
    queryKey: ['megastera-backend', BACKEND_API_BASE_URL, 'season2', 'wallet', address],
    queryFn: ({ signal }) => fetchSeasonTwoWallet(address as Address, signal),
    enabled: Boolean(address),
    refetchInterval: 60_000,
    retry: false,
  });
}

export function useSeasonTwoLeaderboard() {
  return useQuery({
    queryKey: ['megastera-backend', BACKEND_API_BASE_URL, 'season2', 'leaderboard'],
    queryFn: ({ signal }) => fetchSeasonTwoLeaderboard(signal),
    refetchInterval: 60_000,
    retry: false,
  });
}
