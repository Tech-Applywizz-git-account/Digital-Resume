import { beforeAll, afterAll, afterEach, vi } from 'vitest';

// Global test timeout
beforeAll(() => {
    vi.setConfig({ testTimeout: 10000 });
});

afterEach(() => {
    vi.clearAllMocks();
});

afterAll(() => {
    vi.resetAllMocks();
});