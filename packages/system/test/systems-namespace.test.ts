import { describe, expect, it } from 'vitest';
import { Systems } from '../src/index';
import { MailboxSystem } from '../src/mail/mailbox';
import { BrowserDatabaseSystem } from '../src/browser/browser-database';
import { BrowserStorageSystem } from '../src/browser/browser-storage';
import { MessageBusSystem } from '../src/bus/message-bus';
import { CacheSystem } from '../src/cache/cache';
import { DocumentDatabaseSystem, SqlDatabaseSystem } from '../src/core/tables';
import { ExternalApiSystem } from '../src/http/operations/operation-composite';

// System classes are abstract: only the re-export identity is checked. That is what
// guarantees extending `Systems.Mailbox` extends MailboxSystem without knowing the file name.
describe('Systems — discoverable namespace of system kinds', () => {
  it('maps each kind to its class (typed re-export, not a copy)', () => {
    expect(Systems.Mailbox).toBe(MailboxSystem);
    expect(Systems.MessageBus).toBe(MessageBusSystem);
    expect(Systems.Cache).toBe(CacheSystem);
    expect(Systems.SqlDatabase).toBe(SqlDatabaseSystem);
    expect(Systems.DocumentDatabase).toBe(DocumentDatabaseSystem);
    expect(Systems.BrowserStorage).toBe(BrowserStorageSystem);
    expect(Systems.BrowserDatabase).toBe(BrowserDatabaseSystem);
    expect(Systems.ExternalApi).toBe(ExternalApiSystem);
  });
});
