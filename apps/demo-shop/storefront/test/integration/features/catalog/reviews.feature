Feature: Reviews

  Everybody reads what customers think of a product: the average, how many gave each rating, the latest reviews.
  A signed-in customer rates it, with a comment if they wish; a rating comes first, the comment is optional.

  Scenario: The product page shows the average, the shares and the latest reviews
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has these reviews of "desk-lamp":
      | author | rating | comment                   | posted     |
      | Chloé  | 5      | Love the warm light       | 2026-10-08 |
      | Marc   | 4      | Good, the cable is short  | 2026-10-02 |
      | Inès   | 5      | Second one bought         | 2026-09-19 |
    When a visitor opens the product "desk-lamp"
    Then the product is rated "4.7" from "3 reviews"
    And the ratings are shared as:
      | stars | count |
      | 5 ★   | 2     |
      | 4 ★   | 1     |
      | 3 ★   | 0     |
      | 2 ★   | 0     |
      | 1 ★   | 0     |
    And the first review is by "Chloé", "5 out of 5 stars": "Love the warm light"

  Scenario: A visitor reads the reviews, and is asked to sign in to rate
    Given catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    When a visitor opens the product "desk-lamp"
    Then the product has no review yet
    And signing in is asked before rating

  Scenario: A customer rates a product and comments on it
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has these reviews of "desk-lamp":
      | author | rating | comment             | posted     |
      | Chloé  | 5      | Love the warm light | 2026-10-08 |
    And catalog publishes the review of "desk-lamp" by "Customer": 4 stars, "The switch is a bit stiff"
    When the customer posts a review of "desk-lamp": 4 stars, "The switch is a bit stiff"
    Then catalog received a review of "desk-lamp": 4 stars, "The switch is a bit stiff"
    And a success toast reads "Thanks for your review"
    And the first review is by "Customer", "4 out of 5 stars": "The switch is a bit stiff"
    And the product is rated "4.5" from "2 reviews"

  Scenario: A review cannot be posted before a rating is chosen
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    When the customer opens the product "desk-lamp"
    Then the review cannot be posted yet
    When the customer gives it 5 stars
    Then the review can be posted
    And the rating given is 5 stars

  Scenario: A rating alone is a review: the comment is optional
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    And catalog publishes the review of "desk-lamp" by "Customer": 5 stars, ""
    When the customer posts a review of "desk-lamp": 5 stars, no comment
    Then catalog received a review of "desk-lamp": 5 stars, ""
    And a success toast reads "Thanks for your review"
    And the product is rated "5" from "1 review"

  Scenario: A review that cannot be posted keeps what was written
    Given the customer is signed in
    And catalog sells "desk-lamp" named "Desk lamp" at "24.00"
    And catalog has no review of "desk-lamp"
    And catalog cannot publish a review
    When the customer posts a review of "desk-lamp": 3 stars, "Fine for the price"
    Then catalog received a review of "desk-lamp": 3 stars, "Fine for the price"
    And an error toast reads "Your review could not be posted, try again"
    And the comment "Fine for the price" is still there
    And the browser keeps the review of "desk-lamp" started as "Fine for the price"
