Feature: Following an order

  An order's page shows its status and its parcel. News of the parcel is pushed on the live channel as it
  happens: a toast wherever the customer is in the app, and a line in the order's tracking.

  Background:
    Given the customer is signed in
    And orders shows "o-1001": 1 "desk-lamp" at "24.00", "CONFIRMED"

  Scenario: An order shows its status and its parcel
    Given shipping shows the parcel of "o-1001" "HANDED_OVER" with tracking "TRK-42"
    When the customer opens the order "o-1001"
    Then the order shows the status "Confirmed"
    And the delivery shows "Handed over to the carrier" with tracking "TRK-42"

  Scenario: An order shows the product bought, with its photo
    Given shipping has no parcel for "o-1001" yet
    And catalog sells "desk-lamp" named "Desk lamp" at "26.00" with the photo "/assets/products/desk-lamp.webp"
    When the customer opens the order "o-1001"
    Then catalog was asked for the product "desk-lamp"
    And the order shows "Desk lamp" with the photo "/assets/products/desk-lamp.webp", "1 × €24.00 — €24.00"

  Scenario: A product no longer on sale is shown by its reference
    Given shipping has no parcel for "o-1001" yet
    And catalog no longer sells "desk-lamp"
    When the customer opens the order "o-1001"
    Then catalog was asked for the product "desk-lamp"
    And the order shows "desk-lamp" without a photo, "1 × €24.00 — €24.00"

  Scenario: The customer stops following the parcel of an order
    Given shipping has no parcel for "o-1001" yet
    When the customer opens the order "o-1001"
    And the customer stops following the parcel
    Then the page asks notifications to stop telling about "o-1001"
    And the order says "You will no longer be told about this parcel"

  Scenario: Opening an order keeps its parcel followed
    Given shipping has no parcel for "o-1001" yet
    When the customer opens the order "o-1001"
    Then the page asks notifications to stop telling about no order

  @use-case:showParcelLeft
  Scenario: The parcel ships while the customer watches the order
    Given shipping has no parcel for "o-1001" yet
    When the customer opens the order "o-1001"
    Then the delivery shows "Not shipped yet"
    When the parcel of "o-1001" ships with tracking "TRK-42"
    Then an info toast reads "Order o-1001 has shipped (tracking TRK-42)"
    And the tracking of the order reads "Order o-1001 has shipped (tracking TRK-42)"
    And the delivery shows "Handed over to the carrier" with tracking "TRK-42"

  # The live channel outlives a navigation inside the app (a click, routed); an address would reload the app and lose it.
  @use-case:showParcelDelivered
  Scenario: News of the parcel reaches the customer on another tab
    Given shipping has no parcel for "o-1001" yet
    And catalog sells in "lamps":
      | sku       | name      | price |
      | desk-lamp | Desk lamp | 24.00 |
    When the customer opens the order "o-1001"
    And the customer goes to the "Catalog" tab
    And the parcel of "o-1001" is delivered
    Then the customer lands on "/products"
    And an info toast reads "Order o-1001 has been delivered"
