import { describe, expect, it } from "vitest";
import {
  portAnswerOf,
  settingsShownOf,
  settingsViewOf,
} from "../../../../../../src/report/pages/shared/rail/settings/settings-view";
import { inEnglish } from "../../../run-report/back/home/in-english";

const words = { portSaved: "Saved.", file: "Your settings: {file}" };

describe("the settings panel, drawn by the server", () => {
  it("says its texts and the languages, the page one chosen", () => {
    expect({
      en: inEnglish(settingsViewOf("en")),
      fr: settingsViewOf("fr").languages,
    }).toEqual({
      en: {
        open: "Settings",
        language: "Language",
        languagesLabel: "Language",
        languages: [
          { code: "en", name: "English", on: true },
          { code: "fr", name: "Français", on: false },
        ],
        port: "Port of the served report",
        save: "Save",
        words: {
          portSaved: "Saved — applied at the next launch.",
          file: "Your settings: {file}",
        },
      },
      fr: [
        { code: "en", name: "English", on: false },
        { code: "fr", name: "Français", on: true },
      ],
    });
  });
});

describe("the settings read from the server", () => {
  it("says the port and the file of the settings", () => {
    expect(
      settingsShownOf(
        { port: 4321, file: "/home/me/.semantic-cucumber/settings.json" },
        words,
      ),
    ).toEqual({
      port: "4321",
      file: "Your settings: /home/me/.semantic-cucumber/settings.json",
    });
  });
});

describe("the answer on the port", () => {
  it("says it is saved, or the refusal as bad", () => {
    expect([
      portAnswerOf(undefined, words),
      portAnswerOf("a port from 1024 to 65535", words),
    ]).toEqual([
      { text: "Saved.", bad: false },
      { text: "a port from 1024 to 65535", bad: true },
    ]);
  });
});
