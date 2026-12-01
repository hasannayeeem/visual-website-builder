import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EditorShell } from './EditorShell';

describe('EditorShell', () => {
  it('renders the application title and the three editor regions', () => {
    render(<EditorShell />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'AI-Assisted Website Builder' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Component library' })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: 'Canvas' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Properties' })).toBeInTheDocument();
  });
});
