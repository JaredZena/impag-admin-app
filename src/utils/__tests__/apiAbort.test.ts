import { afterEach, expect, test, vi } from 'vitest';
import { apiRequest } from '@/utils/api';
import { reportClientError } from '@/utils/activity/recorder';

vi.mock('@/utils/activity/recorder', () => ({ API_MARK: 'mark', newId: () => 'id', reportClientError: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(reportClientError).mockReset();
});

const failing = () => {
  localStorage.setItem('google_token', 't');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
};

test('a cancelled search is not logged as «Sin conexión»', async () => {
  failing();
  const ctrl = new AbortController();
  ctrl.abort();
  await expect(apiRequest('/products?name=a', { signal: ctrl.signal })).rejects.toThrow();
  expect(reportClientError).not.toHaveBeenCalled();
});

test('a real connection failure still is', async () => {
  failing();
  await expect(apiRequest('/products', { signal: new AbortController().signal })).rejects.toThrow('Sin conexión');
  expect(reportClientError).toHaveBeenCalledWith(expect.objectContaining({ kind: 'network_error' }));
});
