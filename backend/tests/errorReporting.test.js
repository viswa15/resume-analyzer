// backend/tests/errorReporting.test.js
jest.mock('@sentry/node', () => ({ captureException: jest.fn() }));
const Sentry = require('@sentry/node');
const errorHandler = require('../middleware/errorHandler');
const ApiError = require('../utils/ApiError');

const run = (err, user) => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  errorHandler(err, { method: 'POST', originalUrl: '/api/resumes/upload?x=1', user }, res, () => {});
  return res;
};

describe('error reporting to Sentry', () => {
  beforeEach(() => Sentry.captureException.mockClear());

  it('reports server errors with the user id only', () => {
    run(new Error('db exploded'), { id: 42, email: 'someone@example.com' });

    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    const [, context] = Sentry.captureException.mock.calls[0];
    expect(context.user).toEqual({ id: '42' });
    expect(JSON.stringify(context)).not.toContain('someone@example.com');
    expect(context.tags.route).toBe('/api/resumes/upload');
  });

  it('reports AI timeouts (504)', () => {
    run(new ApiError(504, 'The AI service took too long to respond.'));
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('does not report user mistakes (4xx)', () => {
    run(new ApiError(400, 'Enter the 6-digit code from the email.'));
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
