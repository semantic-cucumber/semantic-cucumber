Feature: The browser takes the language and time zone of the actor who acts

  Two members signed in through the page take turns in one browser, each with its own language and time zone: the
  page sees them in the browser, and the service receives the language with the page's own requests.

  Scenario: Two members of different languages take turns in one browser
    Given Ada is a member
    And Ada speaks "fr-FR" from "Asia/Tokyo"
    And Bob is a member
    And Bob speaks "de-DE" from "Europe/Paris"
    When Ada asks the page where its visitor is from
    Then the page hears "fr-FR" from "Asia/Tokyo"
    When Bob asks the page where its visitor is from
    Then the page hears "de-DE" from "Europe/Paris"
    When Ada asks the page where its visitor is from
    Then the page hears "fr-FR" from "Asia/Tokyo"
