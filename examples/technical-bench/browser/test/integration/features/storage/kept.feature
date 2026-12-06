Feature: What the browser keeps beside a session is declared, set before the page loads and read back

  The tab, a cookie that is no session and an IndexedDB database the page opens itself: each is a system the suite
  declares, which a Given sets before the page loads and a Then reads after the page wrote in it.

  Scenario: The page finds what the browser kept for it
    Given Ada is a member
    And the tab keeps the draft "half-written"
    And the browser keeps the theme "light" in a cookie
    And the browser database keeps the note "buy milk"
    When Ada opens the kept page
    Then the page shows the draft "half-written"
    And the page shows the theme "light"
    And the page shows the note "buy milk"

  Scenario: What the page keeps is read back from the browser
    Given Ada is a member
    When Ada keeps their work
    Then the tab now keeps the draft "kept draft"
    And the browser now keeps the theme "dark" in a cookie
    And the browser database now keeps the note "kept note"
