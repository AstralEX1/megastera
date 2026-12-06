// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  account: { address: undefined as string | undefined },
  planets: undefined as unknown[] | undefined,
}));

vi.mock('wagmi', () => ({ useAccount: () => mocks.account }));
vi.mock('@/hooks/useBackendPlanets', () => ({
  useBackendPlanets: () => ({ data: mocks.planets, isLoading: false }),
}));
// Planet sprites rasterise a full frame each; the page logic is what is under test here.
vi.mock('@/components/stars/PlanetSprite', () => ({
  PlanetSprite: ({ planet }: { planet: { name: string } }) => (
    <span data-testid="planet-sprite">{planet.name}</span>
  ),
}));

import { GalaxyPage } from './GalaxyPage';

beforeEach(() => window.localStorage.clear());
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
    const before = within(system).getByRole('heading', { name: /In orbit/ }).textContent;

    fireEvent.click(within(system).getByRole('button', { name: /Thalassa/ }));
    expect(within(system).getByText(/Placing/).parentElement).toHaveTextContent('Placing Thalassa');
    const orbit = within(system)
      .getAllByRole('button', { name: /^Orbit \d/ })
      .find((button) => !button.hasAttribute('disabled'));
    expect(orbit).toBeDefined();
    expect(orbit).toHaveAccessibleName(/Orbit \d, \w+, [+-]\d/);
    fireEvent.click(orbit as HTMLElement);

    expect(within(system).getByRole('heading', { name: /In orbit/ }).textContent).not.toBe(before);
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
    expect(within(forge).getByRole('list', { name: 'Rarity odds' })).toBeInTheDocument();
    expect(within(forge).getByTitle('Core output per day')).toBeInTheDocument();
    fireEvent.click(within(forge).getByRole('button', { name: 'Fuse' }));

    expect(screen.getByText('System 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Galaxy map, 2 stars')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('System 1 of 2')).toBeInTheDocument();
  });
});
