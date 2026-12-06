import { CustomersUnavailableError, type CustomerDirectory } from './review.ts';

export class HttpCustomerDirectory implements CustomerDirectory {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  // A 401 is an answer — customers no longer knows this customer — where any other failure means it could not answer.
  async nameOf(authorization: string): Promise<string | undefined> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/customers/me`, { headers: { Authorization: authorization } });
    } catch (error) {
      throw new CustomersUnavailableError('customers could not be reached', { cause: error });
    }
    if (response.status === 401) return undefined;
    if (!response.ok) throw new CustomersUnavailableError(`customers could not give the name: HTTP ${response.status}`);
    const { name } = (await response.json()) as { name?: unknown };
    return typeof name === 'string' ? name : undefined;
  }
}
