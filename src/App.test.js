import { render, screen } from '@testing-library/react';
import App from './App';

test('renders login page', async () => {
  render(<App />);
  expect(await screen.findByRole('heading', { name: /sign in with email/i })).toBeInTheDocument();
});
