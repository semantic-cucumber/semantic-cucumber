import { httpDriver, optionalHttpDriver } from './driver-registry';
import { recordedRequestWith, type ExternalApiDriver, type RecordedRequest } from '../http/external-api.driver';
import { fetchWiremockAdminClient } from '../http/wiremock-admin-client';
import { MountedApiDriver, mountAddress, resolvedMount } from './mount-points';
import { WiremockDriver } from '../http/wiremock.driver';

// On `globalThis`: front() loads the Playwright package in CommonJS, whose copy of this module reads what an ESM
// project declared.
const MOUNT_POINTS = Symbol.for('@semantic-cucumber/mount-points');
const shared = globalThis as { [MOUNT_POINTS]?: Readonly<Record<string, string>> };
const mountedDrivers = new Map<string, ExternalApiDriver>();
const ownServers = new Map<string, ExternalApiDriver>();

/** The backends `mocks.mountPoints` gives an address of their own; the others stay at the root of `withExternalApis`. */
export function useMountPoints(declared: Readonly<Record<string, string>>): void {
  shared[MOUNT_POINTS] = declared;
  mountedDrivers.clear();
  ownServers.clear();
}

export function declaredMountPoints(): Readonly<Record<string, string>> {
  return shared[MOUNT_POINTS] ?? {};
}

/** The mock server a backend's operations stub and read: its mount point, else the one `withExternalApis` declares. */
export function httpDriverFor(backend: string): ExternalApiDriver {
  const at = declaredMountPoints()[backend];
  if (at === undefined) return httpDriver();
  const known = mountedDrivers.get(at);
  if (known !== undefined) return known;
  const { server, prefix } = resolvedMount(at);
  const driver = new MountedApiDriver(onSharedServer(server) ? httpDriver() : ownServer(server!), prefix);
  mountedDrivers.set(at, driver);
  return driver;
}

/** Where a backend is mocked, the same text for backends that share it: what tells a shared route from two. */
export function mountAddressOf(backend: string): string {
  return mountAddress(declaredMountPoints()[backend]);
}

/**
 * Every call the mock servers received, each read as its backend's operations read it: a call under a mount point
 * loses its prefix, so the calls no operation recognises are told from the others whatever their address.
 */
export async function everyMockedCall(): Promise<RecordedRequest[]> {
  return (await mockedCallsByServer()).flatMap(({ calls }) => calls);
}

/** The calls of each mock server, by its address (empty for the root of the shared one), each journal in write order. */
export async function mockedCallsByServer(): Promise<{ readonly address: string; readonly calls: RecordedRequest[] }[]> {
  const shared = optionalHttpDriver();
  // Without a shared server, a mount point under a path has nowhere to be; one on a server of its own is still read.
  const mounted = [...new Set(Object.values(declaredMountPoints()))].filter((at) => shared !== undefined || resolvedMount(at).server !== undefined);
  const prefixesOfShared = mounted.map(resolvedMount).filter(({ server, prefix }) => onSharedServer(server) && prefix !== '');
  const atRoot = shared === undefined ? [] : (await shared.everything()).filter((call) => !prefixesOfShared.some(({ prefix }) => isUnder(call.url, prefix)));
  const underMounts = await Promise.all(
    mounted.map(async (at) => ({ address: mountAddress(at), calls: (await httpDriverFor(backendAt(at)).everything()).map((call) => recordedRequestWith(call, { mountedAt: mountAddress(at) })) })),
  );
  return [...(shared === undefined ? [] : [{ address: '', calls: atRoot }]), ...underMounts];
}

/** The ids of the mappings on every mock server: a mount point under a path shares the shared server's. */
export async function mockMappingIds(): Promise<ReadonlySet<string>> {
  const shared = optionalHttpDriver();
  const ownOrigins = [...new Set(Object.values(declaredMountPoints()).map((at) => resolvedMount(at).server).filter((server) => !onSharedServer(server)))] as string[];
  const servers = [...(shared === undefined ? [] : [shared]), ...ownOrigins.map(ownServer)];
  const mappings = (await Promise.all(servers.map(async (server) => (await server.mappings?.()) ?? []))).flat();
  return new Set(mappings.flatMap((mapping) => (typeof mapping['id'] === 'string' ? [mapping['id']] : [])));
}

// A second driver for the shared server would not know the mocks of the first: no answer would follow a write across
// them, and the calls under the mount point would be read twice.
function onSharedServer(server: string | undefined): boolean {
  if (server === undefined) return true;
  const shared = optionalHttpDriver()?.address;
  return shared !== undefined && server === new URL(shared).href.replace(/\/$/, '');
}

function backendAt(at: string): string {
  return Object.entries(declaredMountPoints()).find(([, declared]) => declared === at)?.[0] ?? '';
}

function ownServer(origin: string): ExternalApiDriver {
  const known = ownServers.get(origin);
  if (known !== undefined) return known;
  const driver = WiremockDriver.of(fetchWiremockAdminClient(origin));
  ownServers.set(origin, driver);
  return driver;
}

function isUnder(url: string, prefix: string): boolean {
  const { pathname } = new URL(url, 'http://mounted.invalid');
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
