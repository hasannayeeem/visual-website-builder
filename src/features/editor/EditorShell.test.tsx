import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorShell } from './EditorShell';

afterEach(() => {
  window.localStorage.clear();
});

describe('EditorShell', () => {
  it('renders the application title and the three editor regions', () => {
    render(<EditorShell />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'AI-Assisted Website Builder' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Component library' })).toBeInTheDocument();
    // P5 replacement of the P1 placeholder assertion: the canvas is a labelled region
    // (SPEC §10.3) inside the main editor area.
    expect(screen.getByRole('region', { name: 'Canvas' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Properties' })).toBeInTheDocument();
  });

  it('starts with a blank page (one empty section) after mount', () => {
    render(<EditorShell />);
    const canvas = screen.getByRole('region', { name: 'Canvas' });
    expect(within(canvas).getAllByTestId('canvas-node')).toHaveLength(1);
    expect(within(canvas).getByRole('button', { name: 'Section 1' })).toBeInTheDocument();
  });
});
