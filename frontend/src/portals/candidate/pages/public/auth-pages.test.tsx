import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, it, expect, vi } from 'vitest';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';

// Mock candidate session hooks and APIs
const mockLogin = vi.fn();
const mockRegister = vi.fn();

vi.mock('../../lib/session', () => ({
  useCandidateAuth: () => ({
    login: mockLogin,
    register: mockRegister,
  }),
}));

vi.mock('../../lib/api', () => ({
  candidateApi: {
    get: vi.fn().mockResolvedValue({ onboardingStatus: 'COMPLETE' }),
    post: vi.fn().mockResolvedValue({ accessToken: 'mock_token' }),
  },
}));

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>{ui}</BrowserRouter>
    </QueryClientProvider>,
  );
}

describe('Candidate Authentication Pages Optimization & Integrity', () => {
  beforeAll(() => {
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders LoginPage in under 400ms with all required elements', () => {
    const t0 = performance.now();
    renderWithProviders(<LoginPage />);
    const renderTime = performance.now() - t0;

    // Measured virtual DOM render under target threshold
    expect(renderTime).toBeLessThan(400);

    // Verify key fields and elements
    expect(screen.getByLabelText(/Email Address/i)).toBeTruthy();
    expect(screen.getByLabelText(/^Password$/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Sign In$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Forgot password\?/i })).toBeTruthy();
  });

  it('toggles password visibility correctly on LoginPage', () => {
    renderWithProviders(<LoginPage />);
    const passwordInput = screen.getByPlaceholderText(/Enter your password/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByLabelText(/Show password/i);
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');

    const hideBtn = screen.getByLabelText(/Hide password/i);
    fireEvent.click(hideBtn);
    expect(passwordInput.type).toBe('password');
  });

  it('renders RegisterPage in under 400ms with all fields and controls', () => {
    const t0 = performance.now();
    renderWithProviders(<RegisterPage />);
    const renderTime = performance.now() - t0;

    expect(renderTime).toBeLessThan(400);

    // Verify all preserved fields
    expect(screen.getByLabelText(/First Name/i)).toBeTruthy();
    expect(screen.getByLabelText(/Last Name/i)).toBeTruthy();
    expect(screen.getByLabelText(/Email Address/i)).toBeTruthy();
    expect(screen.getByLabelText(/Phone Number/i)).toBeTruthy();
    expect(screen.getByLabelText(/Country Code/i)).toBeTruthy();
    expect(screen.getByLabelText(/^Password$/i)).toBeTruthy();
    expect(screen.getByLabelText(/^Confirm Password$/i)).toBeTruthy();

    // Verify recruiter visibility preference and terms consent checkboxes
    expect(screen.getByText(/Allow verified recruiters to discover my profile/i)).toBeTruthy();
    expect(screen.getByText(/Terms of Service/i)).toBeTruthy();
    expect(screen.getByText(/Privacy Notice/i)).toBeTruthy();

    // Verify submit button is disabled initially until form is valid
    const submitBtn = screen.getByRole('button', { name: /Create Account/i });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('validates password requirements and enables Create Account upon completion', async () => {
    mockRegister.mockResolvedValueOnce({ accessToken: 'test-token', user: { id: 'u1' } });
    renderWithProviders(<RegisterPage />);

    const firstNameInput = screen.getByPlaceholderText('Jane');
    const lastNameInput = screen.getByPlaceholderText('Doe');
    const emailInput = screen.getByPlaceholderText('jane.doe@example.com');
    const passwordInput = screen.getByPlaceholderText('Enter password');
    const confirmInput = screen.getByPlaceholderText('Confirm password');

    fireEvent.change(firstNameInput, { target: { value: 'Jane' } });
    fireEvent.change(lastNameInput, { target: { value: 'Doe' } });
    fireEvent.change(emailInput, { target: { value: 'jane.doe@example.com' } });

    // Enter a password that satisfies all 4 requirements: 8+ chars, 1 uppercase, 1 number, 1 special
    fireEvent.change(passwordInput, { target: { value: 'SecurePass123!' } });
    fireEvent.change(confirmInput, { target: { value: 'SecurePass123!' } });

    // Check recruiter visibility preference checkbox
    const recruiterCheckbox = screen.getByLabelText(/Allow verified recruiters to discover my profile/i);
    fireEvent.click(recruiterCheckbox);

    // Check terms checkbox
    const termsCheckbox = screen.getByRole('checkbox', { name: /Terms of Service/i });
    fireEvent.click(termsCheckbox);

    const submitBtn = screen.getByRole('button', { name: /Create Account/i });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    // Submit form
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'Jane',
          lastName: 'Doe',
          email: 'jane.doe@example.com',
          password: 'SecurePass123!',
          visibleToRecruiters: true,
        }),
      );
    });
  });

  it('displays authentic notice and never simulates auth redirect on Google button click', () => {
    renderWithProviders(<LoginPage />);

    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i });
    fireEvent.click(googleBtn);

    expect(
      screen.getByText(/Google Sign-In is not currently available. Please sign in with your email and password./i),
    ).toBeTruthy();
  });

  it('displays authentic support guidance on forgot password without faking email dispatch', () => {
    renderWithProviders(<LoginPage />);

    const forgotBtn = screen.getByRole('button', { name: /Forgot password\?/i });
    fireEvent.click(forgotBtn);

    expect(
      screen.getByText(/Please enter your email address to receive password recovery assistance./i),
    ).toBeTruthy();

    const emailInput = screen.getByLabelText(/Email Address/i);
    fireEvent.change(emailInput, { target: { value: 'candidate@test.com' } });
    fireEvent.click(forgotBtn);

    expect(
      screen.getByText(/Automated password reset is currently unavailable. Please contact support@clyptus.com for account recovery./i),
    ).toBeTruthy();
  });

  it('displays authentic notice on RegisterPage Google button click without simulated registration', () => {
    renderWithProviders(<RegisterPage />);

    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i });
    fireEvent.click(googleBtn);

    expect(
      screen.getByText(/Google Sign-In is not currently available. Please create your account using your email and password./i),
    ).toBeTruthy();
  });
});
