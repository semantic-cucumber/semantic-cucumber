Feature: Recently viewed

  During a visit, the home page recalls the products the visitor looked at, the last one first, to lead back to them.
  The tab keeps them for the visit only: a new tab starts a new visit.

  Scenario: A product a visitor opens is remembered for the rest of the visit
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    When a visitor opens the product "desk-lamp"
    Then the tab remembers "desk-lamp" was viewed

  Scenario: The home page recalls what the visitor viewed during the visit
    Given the visitor viewed "Desk lamp" earlier in this tab
    When a visitor opens the home page
    Then the home page recalls "Desk lamp" among the recently viewed

  Scenario: A first visit recalls nothing
    When a visitor opens the home page
    Then the home page recalls nothing recently viewed
