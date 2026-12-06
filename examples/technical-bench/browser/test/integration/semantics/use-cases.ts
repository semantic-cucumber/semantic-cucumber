import { UseCases } from '@semantic-cucumber/cucumber';

import { ArchivePage } from './pages/archive.page';
import { LatePage } from './pages/late.page';
import { NotesPage } from './pages/notes.page';
import { PostcodePage } from './pages/postcode.page';
import { PricePage } from './pages/price.page';

export const saveNotes = UseCases.create({
  description: 'Save the notes',
  ui: {
    access: 'public',
    exec: async (member) => {
      await member.open(NotesPage);
      await member.click(NotesPage.save);
    },
  },
});

export const stampThePage = UseCases.create({
  description: 'Stamp the page',
  ui: {
    access: 'public',
    exec: async (member) => {
      await member.open(LatePage);
      await member.click(LatePage.stamp);
    },
  },
});

export const readTheArchive = UseCases.create({
  description: 'Read the archived notes',
  ui: {
    access: 'authenticated',
    exec: async (reader) => {
      await reader.open(ArchivePage);
    },
  },
});

export const refreshThePrice = UseCases.create({
  description: 'Refresh the price',
  ui: {
    access: 'public',
    exec: async (member) => {
      await member.open(PricePage);
      await member.click(PricePage.refresh);
    },
  },
});

export const checkAPostcode = UseCases.create({
  description: 'Check a postcode',
  ui: {
    access: 'public',
    exec: async (member, { postcode }: { postcode: string }) => {
      await member.open(PostcodePage);
      await member.fill(PostcodePage.postcode, postcode);
      await member.click(PostcodePage.check);
    },
  },
});
