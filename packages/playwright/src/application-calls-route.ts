import type { Page } from '@playwright/test';
import type { InterceptedRequest, InterceptedResponse } from '@semantic-cucumber/system';

/** Only application calls (fetch/xhr) reach the handler: the document, scripts and styles go to the real server. */
export async function routeApplicationCalls(page: Page, handle: (request: InterceptedRequest) => InterceptedResponse | null): Promise<void> {
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.resourceType() !== 'fetch' && request.resourceType() !== 'xhr') {
      // Fallback, not continue: the blank page between scenarios is served by a route of its own.
      await route.fallback();
      return;
    }
    const response = handle({
      method: request.method(),
      url: request.url(),
      headers: request.headers(),
      body: request.postData() ?? '',
    });
    if (response === null) {
      await route.continue();
      return;
    }
    const body = typeof response.body === 'string' ? response.body : Buffer.from(response.body);
    await route.fulfill({ status: response.status, body, ...(response.contentType === undefined ? {} : { contentType: response.contentType }) });
  });
}
