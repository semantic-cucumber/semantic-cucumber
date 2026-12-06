import { describe, expect, it } from 'vitest';
import { asCalled, callSampleOf, recordedFile, recordedStatus } from '../../../../src/model/facts/run/call-samples';

describe('what a recorded call got', () => {
  it('shows the address the application called, not the route a mount point shortened it to', () => {
    const raw = JSON.stringify({ method: 'GET', url: 'http://localhost:4200/categories/lamps/products', calledUrl: 'http://localhost:4200/api/catalog/categories/lamps/products', responseStatus: 200 });

    expect(callSampleOf(raw, 'features/catalog.feature:3|Browse')?.url).toBe('http://localhost:4200/api/catalog/categories/lamps/products');
    expect(JSON.parse(asCalled(raw))).toEqual({ method: 'GET', url: 'http://localhost:4200/api/catalog/categories/lamps/products', responseStatus: 200 });
  });

  it('leaves a call no mount point shortened as it was recorded', () => {
    const raw = JSON.stringify({ method: 'GET', url: '/stock/9' });

    expect(asCalled(raw)).toBe(raw);
  });

  it('reads the code the mock answered, written as a number or as text', () => {
    expect([recordedStatus({ url: '/stock/9', responseStatus: 404 }), recordedStatus({ url: '/stock/9', responseStatus: '503' })]).toEqual([404, '503']);
  });

  it('reads nothing from a call the mock did not answer', () => {
    expect([recordedStatus({ url: '/stock/9' }), recordedStatus({ url: '/stock/9', responseStatus: null })]).toEqual([undefined, undefined]);
  });

  it('reads the file a mock answered with, and nothing from a call a body answered', () => {
    const file = { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 };
    expect(recordedFile({ responseStatus: 200, responseFile: file })).toEqual(file);
    expect(recordedFile({ responseStatus: 200, responseBodyText: '{}' })).toBeUndefined();
    expect(recordedFile({ responseFile: { name: 'half a file' } })).toBeUndefined();
  });

  it('keeps the file in the sample of a call a file answered', () => {
    const file = { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 };
    expect(callSampleOf(JSON.stringify({ url: '/thumbnails/7', method: 'GET', responseStatus: 200, responseFile: file }), 'photos.feature:3|A photo')).toEqual({
      scenario: 'A photo',
      url: '/thumbnails/7',
      status: 200,
      responseFile: file,
    });
  });
});
