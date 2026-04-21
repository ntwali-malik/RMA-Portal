import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RmaDashboard from './RmaDashboard';

jest.mock('../services/userService', () => ({
  ...jest.requireActual('../services/userService'),
  getCurrentUser: jest.fn(() =>
    Promise.resolve({
      user: {
        email: 'admin@test.com',
        firstName: 'Ada',
        lastName: 'Admin',
      },
    })
  ),
}));

function adminJwt() {
  const payload = btoa(JSON.stringify({ role: 'ADMIN' }));
  return `e30.${payload}.x`;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('rma_auth_token', adminJwt());
});

test('renders dashboard shell after loading', async () => {
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <RmaDashboard />
    </MemoryRouter>
  );

  await waitFor(() => {
    expect(screen.queryByText(/Loading/i)).not.toBeInTheDocument();
  });

  expect(screen.getByRole('heading', { name: /Operations Dashboard/i })).toBeInTheDocument();
});
