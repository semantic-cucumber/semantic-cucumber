Feature: Hand a parcel over to the carrier

  The warehouse prepares the parcel and hands it over to the carrier, which gives it a
  tracking number. shipping then announces the order shipped, so that the customer is told.
  Only the warehouse hands a parcel over.

  Background:
    Given Will is a warehouse operator
    And a shipment "s-1" of the order "o-1" for "alice@demo-shop.test" is "TO_PREPARE" in "Paris"

  Scenario: The warehouse hands a parcel over
    Given the carrier labels the parcel "TRK-1"
    When Will hands the shipment "s-1" over
    Then Will receives 200
    And the carrier is asked for a label for the order "o-1"
    And the shipment "s-1" goes from "TO_PREPARE" to "HANDED_OVER" with the tracking number "TRK-1"
    And shipping announces that the order "o-1" is shipped with "TRK-1"

  Scenario: A customer cannot hand a parcel over
    Given Alice is a customer
    When Alice hands the shipment "s-1" over
    Then Alice receives 403
    And no shipment is changed

  Scenario: The carrier does not deliver to the city of the shipment
    Given a shipment "s-2" of the order "o-2" for "alice@demo-shop.test" is "TO_PREPARE" in "Ajaccio"
    And the carrier does not deliver to "Ajaccio"
    When Will hands the shipment "s-2" over
    Then Will receives 422
    And no shipment is changed
