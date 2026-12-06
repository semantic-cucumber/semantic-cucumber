@use-case:stopShipment
Feature: Stop the shipment of a cancelled order

  When orders announces a cancellation, shipping stops the shipment if the parcel is still in
  the warehouse. A parcel already with the carrier is left as it is: support settles it with
  the carrier.

  Scenario: An order cancelled before the hand-over is not shipped
    Given a shipment "s-1" of the order "o-1" for "alice@demo-shop.test" is "TO_PREPARE" in "Paris"
    And the carrier accepts to cancel the label "TRK-1"
    When orders announces that the order "o-1" of "alice@demo-shop.test" is cancelled
    Then the shipment "s-1" goes from "TO_PREPARE" to "CANCELLED"

  Scenario: An order cancelled after the hand-over keeps its shipment
    Given a shipment "s-2" of the order "o-2" for "alice@demo-shop.test" is "HANDED_OVER" in "Paris" with "TRK-2"
    When orders announces that the order "o-2" of "alice@demo-shop.test" is cancelled
    Then no shipment is changed for a while
