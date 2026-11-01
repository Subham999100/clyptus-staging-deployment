import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AuditChangesList, ReadableValue } from './activity';

describe('Audit Details Presentation', () => {
  it('renders "What changed" list with human-readable labels and formatted values', () => {
    const changes = {
      priceCents: { from: 500, to: 600 },
      isActive: { from: true, to: false },
      tokenAmount: { from: 1000, to: 2000 },
      billingCycle: { from: 'MONTHLY', to: 'ANNUAL' },
      features: { from: ['Basic Search'], to: ['Basic Search', 'API Access'] },
    };

    render(<AuditChangesList changes={changes} currency="USD" />);

    // Labels
    expect(screen.getByText('Price')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Token amount')).toBeTruthy();
    expect(screen.getByText('Billing cycle')).toBeTruthy();
    expect(screen.getByText('Features')).toBeTruthy();

    // Formatted values
    expect(screen.getByText('$5.00')).toBeTruthy();
    expect(screen.getByText('$6.00')).toBeTruthy();
    expect(screen.getByText('Yes')).toBeTruthy();
    expect(screen.getByText('No')).toBeTruthy();
    expect(screen.getByText('1000')).toBeTruthy();
    expect(screen.getByText('2000')).toBeTruthy();
    expect(screen.getByText('Monthly')).toBeTruthy();
    expect(screen.getByText('Annual')).toBeTruthy();
    expect(screen.getByText('Basic Search')).toBeTruthy();
    expect(screen.getByText('Basic Search, API Access')).toBeTruthy();
  });

  it('confirms old-format entries without changes still render properly via ReadableValue', () => {
    const oldMetadata = {
      updatedFields: ['name', 'description', 'priceCents', 'isActive'],
    };

    render(<ReadableValue value={oldMetadata} />);

    expect(screen.getByText('Updated fields')).toBeTruthy();
    expect(screen.getByText('name')).toBeTruthy();
    expect(screen.getByText('description')).toBeTruthy();
    expect(screen.getByText('priceCents')).toBeTruthy();
    expect(screen.getByText('isActive')).toBeTruthy();
  });
});
