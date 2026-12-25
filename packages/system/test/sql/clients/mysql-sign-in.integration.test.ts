import { afterAll, describe, expect, it } from 'vitest';
import { mysql2Client } from '../../../src/sql/clients/mysql2.client';

const url = process.env['CONTRACT_MYSQL_URL'];

describe.skipIf(url === undefined)('a user signing in to MySQL 8 for the first time, without TLS', () => {
  const root = mysql2Client(url ?? '');
  const created: string[] = [];

  /**
   * The URL of a user the server never signed in: their password is in no cache, so the server has to receive it. One
   * user per test: the client keeps its statements prepared, and a CREATE USER prepared once left the second user of
   * the same name with another password.
   */
  const urlOfNewUser = async (user: string): Promise<string> => {
    await root.query(`CREATE USER '${user}'@'%' IDENTIFIED WITH caching_sha2_password BY 'newcomer'`, []);
    created.push(user);
    await root.query(`GRANT SELECT ON *.* TO '${user}'@'%'`, []);
    const address = new URL(url as string);
    address.username = user;
    address.password = 'newcomer';
    return address.href;
  };

  afterAll(async () => {
    for (const user of created) await root.query(`DROP USER '${user}'@'%'`, []);
    await root.close();
  });

  it('is refused by mysql2, the error saying what to add to the URL', async () => {
    const client = mysql2Client(await urlOfNewUser('refused'));

    await expect(client.query('SELECT 1 AS ok', [])).rejects.toThrow('?allowPublicKeyRetrieval=true');
    await client.close();
  });

  it('is signed in once the URL allows it', async () => {
    const client = mysql2Client(`${await urlOfNewUser('allowed')}?allowPublicKeyRetrieval=true`);

    await expect(client.query('SELECT 1 AS ok', [])).resolves.toEqual([{ ok: 1 }]);
    await client.close();
  });
});
