import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { SubscriptionPauseResume } from '../SubscriptionPauseResume';

describe('SubscriptionPauseResume', () => {
  it('renders loading state', () => {
    render(
      <SubscriptionPauseResume
        mandateId="1"
        status="active"
        supportsResume={true}
        isLoading={true}
        onPause={async () => {}}
        onResume={async () => {}}
      />
    );
    expect(screen.getByText(/loading subscription status/i)).toBeInTheDocument();
  });

  it('renders active subscription and triggers pause', async () => {
    const onPause = vi.fn().mockResolvedValue(undefined);
    render(
      <SubscriptionPauseResume
        mandateId="1"
        status="active"
        nextChargeDate="2025-01-01"
        supportsResume={true}
        onPause={onPause}
        onResume={async () => {}}
      />
    );

    expect(screen.getByText(/Next Charge Date: 2025-01-01/)).toBeInTheDocument();
    const pauseBtn = screen.getByRole('button', { name: /pause subscription 1/i });
    expect(pauseBtn).toBeInTheDocument();

    fireEvent.click(pauseBtn);
    await waitFor(() => expect(onPause).toHaveBeenCalledWith('1'));
  });

  it('renders paused subscription and triggers resume if supported', async () => {
    const onResume = vi.fn().mockResolvedValue(undefined);
    render(
      <SubscriptionPauseResume
        mandateId="2"
        status="paused"
        supportsResume={true}
        onPause={async () => {}}
        onResume={onResume}
      />
    );

    const resumeBtn = screen.getByRole('button', { name: /resume subscription 2/i });
    expect(resumeBtn).toBeInTheDocument();

    fireEvent.click(resumeBtn);
    await waitFor(() => expect(onResume).toHaveBeenCalledWith('2'));
  });

  it('shows error message when passed via prop', () => {
    render(
      <SubscriptionPauseResume
        mandateId="1"
        status="active"
        supportsResume={true}
        error="Network failure"
        onPause={async () => {}}
        onResume={async () => {}}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Network failure');
  });
});
