import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Address } from 'viem';
import { useSignMessage } from 'wagmi';
import { BACKEND_API_BASE_URL } from '@/lib/backendApi';
import {
  fetchGalaxyMap,
  fetchWalletStars,
  requestPlanetOrbit,
  requestStarFuse,
} from '@/lib/starApi';
import { withSiwe } from '@/lib/withSiwe';

const MAP_KEY = ['megastera-backend', BACKEND_API_BASE_URL, 'galaxy-map'] as const;
const starsKey = (address: Address | undefined) =>
  ['megastera-backend', BACKEND_API_BASE_URL, 'stars', address] as const;

/**
 * Server-side stars for a wallet. `map` is null while the server has stars off (404),
 * which is how the page knows to stay on the local demo state.
 */
export function useServerStars(address: Address | undefined) {
  const queryClient = useQueryClient();
  const { signMessageAsync } = useSignMessage();
  const map = useQuery({
    queryKey: MAP_KEY,
    queryFn: ({ signal }) => fetchGalaxyMap(signal),
    staleTime: 15_000,
    retry: false,
  });
  const enabled = Boolean(address && map.data);
  const stars = useQuery({
    queryKey: starsKey(address),
    queryFn: ({ signal }) => fetchWalletStars(address as Address, signal),
    enabled,
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: MAP_KEY }),
      queryClient.invalidateQueries({ queryKey: starsKey(address) }),
      queryClient.invalidateQueries({ queryKey: ['megastera-backend', BACKEND_API_BASE_URL, 'season2'] }),
    ]);
  const authed = <T>(request: (wallet: Address) => Promise<T>) => {
    if (!address) throw new Error('A connected wallet is required.');
    return withSiwe(address, signMessageAsync, () => request(address));
  };

  const fuse = useMutation({
    mutationFn: (args: { planetIds: string[]; slotIndex: number }) =>
      authed((expectedAddress) => requestStarFuse({ ...args, expectedAddress })),
    // A 409 (slot taken meanwhile) also needs the fresh map.
    onSettled: refresh,
  });
  const orbit = useMutation({
    mutationFn: (args: { planetId: string; starId: string | null; orbitIndex?: number }) =>
      authed((expectedAddress) => requestPlanetOrbit({ ...args, expectedAddress })),
    onSettled: refresh,
  });

  return {
    /** null: stars are off on the server (404), or the map has not loaded / failed (see `error`). */
    map: map.data ?? null,
    stars: enabled ? stars.data : undefined,
    loading: map.isLoading || (enabled && stars.isLoading),
    /** A failed read: the page must show it, never fall back to local state for a real wallet. */
    error: map.error ?? (enabled ? stars.error : null),
    retry: () => (map.error ? map.refetch() : stars.refetch()),
    fuse,
    orbit,
  };
}
