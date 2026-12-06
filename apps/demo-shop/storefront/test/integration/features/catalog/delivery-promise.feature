Feature: The delivery promise

  The warehouse ships the same day what is ordered before 2 p.m. The product page tells the customer how long is left
  to be delivered tomorrow, and promises two days once the hour has passed.

  Scenario: Before 2 p.m., the page counts the time left for a delivery tomorrow
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And it is "11:12" for the customer
    When a visitor opens the product "desk-lamp"
    Then the product page promises "Order within 2 h 48 min for delivery tomorrow"

  Scenario: From 2 p.m., the page promises a delivery in two days
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And it is "15:30" for the customer
    When a visitor opens the product "desk-lamp"
    Then the product page promises "Order now for delivery in 2 days"
