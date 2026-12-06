Feature: A review started is not lost

  A customer who starts writing a comment and leaves the page finds it again on coming back: the browser keeps it
  for the product until the review is posted.

  Scenario: The browser keeps a comment as it is written
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    When the customer opens the product "desk-lamp"
    And the customer comments "The light is warm"
    Then the browser keeps the review of "desk-lamp" started as "The light is warm"

  Scenario: A customer comes back to the review they started
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    And the customer started a review of "desk-lamp" saying "The light is warm"
    When the customer opens the product "desk-lamp"
    Then the comment "The light is warm" is still there

  Scenario: A review posted is no longer kept as started
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    And the customer started a review of "desk-lamp" saying "The light is warm"
    And catalog publishes the review of "desk-lamp" by "Customer": 4 stars, "The light is warm"
    When the customer posts a review of "desk-lamp": 4 stars, no comment
    Then catalog received a review of "desk-lamp": 4 stars, "The light is warm"
    And a success toast reads "Thanks for your review"
    And the browser keeps no review of "desk-lamp" started
