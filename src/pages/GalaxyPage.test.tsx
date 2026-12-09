// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  account: { address: undefined as string | undefined },
  planets: undefined as unknown[] | undefined,
  planetsQuery: null as null | Record<string, unknown>,
  server: null as null | Record<string, unknown>,
  mining: [] as { planetId: string; upgradeLevel: number }[],
}));

vi.mock('wagmi', () => ({ useAccount: () => mocks.account }));
vi.mock('@/hooks/useBackendPlanets', () => ({
  useBackendPlanets: () =>
    mocks.planetsQuery ?? { data: mocks.planets, isLoading: false, isError: false },
}));
vi.mock('@/hooks/useWalletMining', () => ({
  useWalletMining: () => ({ data: { planets: mocks.mining } }),
}));
// Stars off at the server: the page stays on its local state, which these tests drive.
vi.mock('@/hooks/useSeasonTwo', () => ({
  useSeasonTwoWallet: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useServerStars', () => ({
  useServerStars: () =>
    mocks.server ?? {
      map: null,
      stars: undefined,
      loading: false,
      fuse: { mutate: vi.fn(), error: null },
      orbit: { mutate: vi.fn(), error: null },
    },
}));
// Planet sprites rasterise a full frame each; the page logic is what is under test here.
vi.mock('@/components/stars/PlanetSprite', () => ({
  PlanetSprite: ({ planet }: { planet: { name: string } }) => (
    <span data-testid="planet-sprite">{planet.name}</span>
  ),
}));

import { DEMO_PLANETS } from '@/lib/starSystems';
import { deriveStar } from '../../shared/stars';
import { GalaxyPage } from './GalaxyPage';

beforeEach(() => {
  window.localStorage.clear();
  mocks.account.address = undefined;
  mocks.planets = undefined;
  mocks.planetsQuery = null;
  mocks.server = null;
  mocks.mining = [];
});
afterEach(cleanup);

describe('Galaxy page', () => {
  it('renders the demo system with a static star when WebGL is unavailable', () => {
    expect(typeof WebGLRenderingContext).toBe('undefined');
    const { container } = render(<GalaxyPage />);

    expect(screen.getByRole('heading', { name: 'Galaxy' })).toBeInTheDocument();
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Star system' })).toBeInTheDocument();
    expect(screen.getAllByTestId('star-fallback').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-star-canvas="webgl"]')).toBeNull();
    expect(
      screen.getByRole('button', { name: /Yellow star|Red dwarf|White star|Blue giant/ }),
    ).toBeInTheDocument();
  });

  it('previews zone bonuses and places a free planet on an orbit', () => {
    render(<GalaxyPage />);
    const system = screen.getByRole('region', { name: 'Star system' });
    const before = within(system).getByRole('heading', { name: /in orbit/ }).textContent;

    fireEvent.click(within(system).getByRole('button', { name: /Thalassa/ }));
    expect(within(system).getByText(/Placing/).parentElement).toHaveTextContent('Placing Thalassa');
    const orbit = within(system)
      .getAllByRole('button', { name: /^Orbit \d/ })
      .find((button) => !button.hasAttribute('disabled'));
    expect(orbit).toBeDefined();
    expect(orbit).toHaveAccessibleName(/Orbit \d, \w+, [+-]\d/);
    fireEvent.click(orbit as HTMLElement);

    expect(within(system).getByRole('heading', { name: /in orbit/ }).textContent).not.toBe(before);
    expect(within(system).getByRole('button', { name: 'Recall Thalassa' })).toBeInTheDocument();
  });

  it('forges a star from five picked planets and adds it to the galaxy', () => {
    render(<GalaxyPage />);
    const system = screen.getByRole('region', { name: 'Star system' });
    fireEvent.click(within(system).getByRole('tab', { name: 'Forge' }));
    const forge = within(system).getByRole('tabpanel', { name: 'Star forge' });
    // In the Forge tab the free-planet tray becomes the fuse picker.
    const picks = within(system)
      .getAllByRole('button', { pressed: false })
      .filter((button) => !button.getAttribute('aria-label')?.startsWith('Select'));
    for (const button of picks.slice(0, 5)) fireEvent.click(button);

    expect(within(forge).getByRole('status', { name: '5 of 5 selected' })).toBeInTheDocument();
    expect(within(forge).getByRole('list', { name: 'Rarity composition' })).toBeInTheDocument();
    expect(within(forge).getByText(/from the Star core/)).toHaveTextContent(
      /\/day from the Star core/,
    );
    expect(within(forge).getByText(/Free Planets mine at half rate in Season 2/)).toBeInTheDocument();
    expect(within(forge).getByRole('list', { name: 'Rarity composition' })).toHaveTextContent(
      /Common.*Uncommon.*Epic.*Legendary/,
    );
    // First click only opens the confirmation; nothing is fused yet.
    fireEvent.click(within(forge).getByRole('button', { name: 'Fuse 5 planets' }));
    const confirm = within(forge).getByRole('group', { name: 'Confirm fusion' });
    expect(confirm).toHaveTextContent('Fuse 5 planets into one Star?');
    expect(confirm).toHaveTextContent(/used up for good/);
    expect(screen.getByText('System 1 of 1')).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Yes, fuse' }));

    expect(screen.getByText('System 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Galaxy map, 2 stars')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('System 1 of 2')).toBeInTheDocument();
  });

  it('with stars on at the server, places and fuses through the API on a chosen map slot', () => {
    const fused = DEMO_PLANETS.slice(9, 14);
    const star = deriveStar(fused);
    const fuse = vi.fn();
    const orbit = vi.fn();
    mocks.account.address = '0x0000000000000000000000000000000000000001';
    mocks.planets = DEMO_PLANETS.map((planet) => ({ planet: planet.planet }));
    mocks.server = {
      map: Array.from({ length: 4 }, (_, slotIndex) => ({
        slotIndex,
        x: slotIndex / 4,
        y: 0.5,
        star:
          slotIndex === 0
            ? {
                id: 'star-1',
                seed: star.seed,
                starClass: star.starClass,
                rarity: star.rarity,
                ownerAddress: '0x1',
              }
            : null,
      })),
      stars: [
        {
          id: 'star-1',
          slotIndex: 0,
          seed: star.seed,
          ownerAddress: '0x1',
          planetIds: fused.map((planet) => planet.id),
          orbits: [
            {
              planetId: DEMO_PLANETS[0]?.id,
              orbitIndex: 0,
              assignedAt: '2026-12-01T00:00:00.000Z',
              arrivesAt: '2026-12-01T12:00:00.000Z',
            },
          ],
        },
      ],
      loading: false,
      fuse: { mutate: fuse, error: null },
      orbit: { mutate: orbit, error: null },
    };
    render(<GalaxyPage />);
    const system = screen.getByRole('region', { name: 'Star system' });
    expect(screen.queryByText('Demo')).toBeNull();

    fireEvent.click(
      within(system).getByRole('button', { name: `Recall ${DEMO_PLANETS[0]?.name}` }),
    );
    expect(orbit).toHaveBeenCalledWith({ planetId: DEMO_PLANETS[0]?.id, starId: null });

    fireEvent.click(within(system).getByRole('tab', { name: 'Forge' }));
    const picks = within(system)
      .getAllByRole('button', { pressed: false })
      .filter((button) => !button.getAttribute('aria-label')?.startsWith('Select'));
    for (const button of picks.slice(0, 5)) fireEvent.click(button);
    const forge = within(system).getByRole('tabpanel', { name: 'Star forge' });
    // Slot 0 is ours, so the innermost free slot is index 1.
    expect(within(forge).getByText(/Slot 2 · 3 free/)).toBeInTheDocument();
    expect(within(forge).queryByRole('button', { name: /Fuse all/ })).toBeNull();
    fireEvent.click(within(forge).getByRole('button', { name: 'Fuse 5 planets' }));
    expect(fuse).not.toHaveBeenCalled();
    const confirm = within(forge).getByRole('group', { name: 'Confirm fusion' });
    expect(confirm).toHaveTextContent('Your wallet will ask you to sign.');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Yes, fuse' }));
    expect(fuse).toHaveBeenCalledWith(
      { planetIds: expect.arrayContaining([expect.any(String)]), slotIndex: 1 },
      expect.anything(),
    );
    expect((fuse.mock.calls[0]?.[0] as { planetIds: string[] }).planetIds).toHaveLength(5);
  });

  it('keeps upgraded planets out of the forge: the server refuses to fuse them', () => {
    const thalassa = DEMO_PLANETS.find((planet) => planet.name === 'Thalassa');
    mocks.mining = [{ planetId: thalassa?.id ?? '', upgradeLevel: 1 }];
    render(<GalaxyPage />);
    const system = screen.getByRole('region', { name: 'Star system' });
    expect(within(system).getByRole('button', { name: /^Thalassa,/ })).toBeEnabled();
    fireEvent.click(within(system).getByRole('tab', { name: 'Forge' }));
    expect(within(system).getByRole('button', { name: /^Thalassa,/ })).toBeDisabled();
  });

  it('asks before Fuse all and says how many planets it uses up', () => {
    render(<GalaxyPage />);
    const system = screen.getByRole('region', { name: 'Star system' });
    fireEvent.click(within(system).getByRole('tab', { name: 'Forge' }));
    const forge = within(system).getByRole('tabpanel', { name: 'Star forge' });
    expect(within(forge).getByText('Pick 5 planets to forge a Star')).toBeInTheDocument();

    fireEvent.click(
      within(forge).getByRole('button', { name: /^Fuse all: \d+ planets → \d+ Stars?$/ }),
    );
    expect(within(forge).getByRole('group', { name: 'Confirm fusion' })).toHaveTextContent(
      /Fuse \d+ planets into/,
    );
    fireEvent.click(within(forge).getByRole('button', { name: 'Cancel' }));
    expect(within(forge).queryByRole('group', { name: 'Confirm fusion' })).toBeNull();
    expect(screen.getByText('System 1 of 1')).toBeInTheDocument();
  });

  describe('connected wallet', () => {
    const serverMock = (overrides: Record<string, unknown> = {}) => ({
      map: [{ slotIndex: 0, x: 0.5, y: 0.5, star: null }],
      stars: [],
      loading: false,
      error: null,
      retry: vi.fn(),
      fuse: { mutate: vi.fn(), error: null, isPending: false },
      orbit: { mutate: vi.fn(), error: null, isPending: false },
      ...overrides,
    });
    beforeEach(() => {
      mocks.account.address = '0x0000000000000000000000000000000000000001';
      mocks.planets = DEMO_PLANETS.slice(0, 6).map((planet) => ({ planet: planet.planet }));
    });

    it('shows an error with Retry instead of demo planets when the planets request fails', () => {
      const refetch = vi.fn();
      mocks.planetsQuery = {
        data: undefined,
        isLoading: false,
        isError: true,
        error: new Error('HTTP 500'),
        refetch,
      };
      mocks.server = serverMock();
      render(<GalaxyPage />);

      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your planets.");
      expect(screen.queryByText('Demo')).toBeNull();
      expect(screen.queryByRole('region', { name: /Star system|Star forge/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(refetch).toHaveBeenCalled();
    });

    it('shows an error with Retry instead of local stars when the stars request fails', () => {
      window.localStorage.setItem(
        'megastera:stars:v1:demo',
        JSON.stringify({ stars: [], placements: [] }),
      );
      const server = serverMock({
        map: null,
        stars: undefined,
        error: new Error('Stars returned HTTP 502.'),
      });
      mocks.server = server;
      render(<GalaxyPage />);

      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your stars.");
      expect(screen.queryByRole('region', { name: /Star system|Star forge/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(server.retry).toHaveBeenCalled();
    });

    it('disables Fuse while a fusion request is in flight', () => {
      const fuse = { mutate: vi.fn(), error: null, isPending: true };
      mocks.server = serverMock({ fuse });
      render(<GalaxyPage />);
      const forge = screen.getByRole('region', { name: 'Star forge' });
      for (const button of within(forge).getAllByRole('button', { pressed: false })) {
        expect(button).toBeDisabled();
      }
    });

    it('disables Recall and Fuse while a request is in flight', () => {
      const fused = DEMO_PLANETS.slice(9, 14);
      const star = deriveStar(fused);
      mocks.planets = DEMO_PLANETS.map((planet) => ({ planet: planet.planet }));
      const orbit = { mutate: vi.fn(), error: null, isPending: true };
      mocks.server = serverMock({
        map: [
          {
            slotIndex: 0,
            x: 0,
            y: 0.5,
            star: {
              id: 'star-1',
              seed: star.seed,
              starClass: star.starClass,
              rarity: star.rarity,
              ownerAddress: '0x1',
            },
          },
          { slotIndex: 1, x: 0.5, y: 0.5, star: null },
        ],
        stars: [
          {
            id: 'star-1',
            slotIndex: 0,
            seed: star.seed,
            ownerAddress: '0x1',
            planetIds: fused.map((planet) => planet.id),
            orbits: [
              {
                planetId: DEMO_PLANETS[0]?.id,
                orbitIndex: 0,
                assignedAt: '2026-12-01T00:00:00.000Z',
                arrivesAt: '2026-12-01T12:00:00.000Z',
              },
            ],
          },
        ],
        orbit,
      });
      render(<GalaxyPage />);
      const system = screen.getByRole('region', { name: 'Star system' });
      const recall = within(system).getByRole('button', {
        name: `Recall ${DEMO_PLANETS[0]?.name}`,
      });
      expect(recall).toBeDisabled();
      expect(recall).toHaveTextContent('Saving…');
      fireEvent.click(recall);
      expect(orbit.mutate).not.toHaveBeenCalled();
      fireEvent.click(within(system).getByRole('tab', { name: 'Forge' }));
      expect(within(system).getByRole('list', { name: 'Free planets' })).toBeInTheDocument();
      for (const button of within(
        within(system).getByRole('list', { name: 'Free planets' }),
      ).getAllByRole('button')) {
        expect(button).toBeDisabled();
      }
    });
  });
});
