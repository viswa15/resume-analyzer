const { isLocalDatabase } = require('../db/seed-demo');

describe('seed-demo safety check', () => {
  it('treats localhost databases as local', () => {
    expect(isLocalDatabase('postgres://postgres@127.0.0.1:55432/postgres')).toBe(true);
    expect(isLocalDatabase('postgresql://user:pw@localhost/db')).toBe(true);
    expect(isLocalDatabase(undefined)).toBe(true);
  });

  it('refuses hosted databases', () => {
    expect(isLocalDatabase('postgresql://u:p@ep-example-pooler.us-west-2.aws.neon.tech/neondb?sslmode=require')).toBe(false);
    expect(isLocalDatabase('not a url')).toBe(false);
  });
});
