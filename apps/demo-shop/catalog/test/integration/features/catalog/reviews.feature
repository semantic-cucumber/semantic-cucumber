Feature: Review a product

  Anyone reads the reviews of a product on sale: how many give each rating, and the latest
  ones. A signed-in customer rates a product from one to five stars; catalog asks customers
  for their name, with the customer's own token, and shows their first name only.

  Background:
    Given the catalogue holds "mug-blue" on sale at 12.90 in "mugs"

  Scenario: A customer reviews a product
    Given Alice is a customer
    And customers knows the customer as "Alice Martin"
    When Alice rates "mug-blue" 4 stars, saying "Sturdy"
    Then Alice receives 201
    And a review of "mug-blue" by "Alice" giving 4 stars is recorded

  Scenario: A visitor reads the reviews of a product
    Given "mug-blue" has these reviews:
      | author | rating | comment      | postedAt   |
      | Carol  | 4      | Good handle  | 2026-10-03 |
      | Bob    | 5      | Lovely       | 2026-10-01 |
    When the visitor reads the reviews of "mug-blue"
    Then the visitor receives 200
    And the visitor is shown 1 rating of 5 stars
    And the visitor is shown the review of "Carol" first

  Scenario: The reviews of a product not on sale are not shown
    Given the catalogue holds "mug-old" withdrawn at 7.50 in "mugs"
    When the visitor reads the reviews of "mug-old"
    Then the visitor receives 404

  Scenario: A visitor cannot review a product
    When the visitor rates "mug-blue" 4 stars, saying "Sturdy"
    Then the visitor receives 401
    And no review is recorded

  Scenario: A merchandiser cannot review a product
    Given Mia is a merchandiser
    When Mia rates "mug-blue" 5 stars, saying "Best seller"
    Then Mia receives 403
    And no review is recorded

  Scenario: A rating outside one to five stars is refused
    Given Alice is a customer
    When Alice rates "mug-blue" 6 stars, saying "Wow"
    Then Alice receives 400
    And no review is recorded

  Scenario: A customer whose account no longer exists cannot review
    Given Alice is a customer
    And the customer's account no longer exists
    When Alice rates "mug-blue" 4 stars, saying "Sturdy"
    Then Alice receives 401
    And no review is recorded

  Scenario: No review is recorded while customers is unavailable
    Given Alice is a customer
    And customers is unavailable
    When Alice rates "mug-blue" 4 stars, saying "Sturdy"
    Then Alice receives 503
    And no review is recorded
